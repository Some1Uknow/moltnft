#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, CloseAccount, Mint, Token, TokenAccount, Transfer};

declare_id!("7jvfQoaNjYppRDGAdz5BbQaNHf7DdnUsvVhD1NQwP1LD");

const MAX_FEE_BPS: u16 = 1000;
const MAX_ROYALTY_BPS: u16 = 1000;

fn calculate_payouts(price_usdc: u64, fee_bps: u16, royalty_bps: u16) -> Result<(u64, u64, u64)> {
    let fee_amount = (price_usdc as u128)
        .checked_mul(fee_bps as u128)
        .ok_or(MarketplaceError::ArithmeticOverflow)?
        .checked_div(10_000)
        .ok_or(MarketplaceError::ArithmeticOverflow)? as u64;

    let royalty_amount = (price_usdc as u128)
        .checked_mul(royalty_bps as u128)
        .ok_or(MarketplaceError::ArithmeticOverflow)?
        .checked_div(10_000)
        .ok_or(MarketplaceError::ArithmeticOverflow)? as u64;

    let seller_amount = price_usdc
        .checked_sub(fee_amount)
        .ok_or(MarketplaceError::ArithmeticOverflow)?
        .checked_sub(royalty_amount)
        .ok_or(MarketplaceError::ArithmeticOverflow)?;

    Ok((seller_amount, fee_amount, royalty_amount))
}

#[program]
pub mod marketplace {
    use super::*;

    pub fn initialize_marketplace(
        ctx: Context<InitializeMarketplace>,
        fee_bps: u16,
        default_royalty_bps: u16,
    ) -> Result<()> {
        require!(fee_bps <= MAX_FEE_BPS, MarketplaceError::InvalidFeeBps);
        require!(
            default_royalty_bps <= MAX_ROYALTY_BPS,
            MarketplaceError::InvalidRoyaltyBps
        );

        let config = &mut ctx.accounts.marketplace_config;
        config.admin = ctx.accounts.admin.key();
        config.usdc_mint = ctx.accounts.usdc_mint.key();
        config.fee_treasury = ctx.accounts.fee_treasury.key();
        config.fee_bps = fee_bps;
        config.default_royalty_bps = default_royalty_bps;
        config.bump = ctx.bumps.marketplace_config;

        Ok(())
    }

    pub fn update_marketplace(
        ctx: Context<UpdateMarketplace>,
        fee_bps: u16,
        default_royalty_bps: u16,
        fee_treasury: Pubkey,
    ) -> Result<()> {
        require!(fee_bps <= MAX_FEE_BPS, MarketplaceError::InvalidFeeBps);
        require!(
            default_royalty_bps <= MAX_ROYALTY_BPS,
            MarketplaceError::InvalidRoyaltyBps
        );

        let config = &mut ctx.accounts.marketplace_config;
        config.fee_bps = fee_bps;
        config.default_royalty_bps = default_royalty_bps;
        config.fee_treasury = fee_treasury;

        Ok(())
    }

    pub fn create_listing(
        ctx: Context<CreateListing>,
        price_usdc: u64,
        royalty_bps: u16,
    ) -> Result<()> {
        require!(price_usdc > 0, MarketplaceError::InvalidPrice);
        require!(royalty_bps <= MAX_ROYALTY_BPS, MarketplaceError::InvalidRoyaltyBps);

        let listing = &mut ctx.accounts.listing;
        listing.seller = ctx.accounts.seller.key();
        listing.nft_mint = ctx.accounts.nft_mint.key();
        listing.creator = ctx.accounts.creator.key();
        listing.price_usdc = price_usdc;
        listing.royalty_bps = royalty_bps;
        listing.is_active = true;
        listing.bump = ctx.bumps.listing;

        let transfer_ctx = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.seller_nft_ata.to_account_info(),
                to: ctx.accounts.escrow_nft_ata.to_account_info(),
                authority: ctx.accounts.seller.to_account_info(),
            },
        );
        token::transfer(transfer_ctx, 1)?;

        Ok(())
    }

    pub fn cancel_listing(ctx: Context<CancelListing>) -> Result<()> {
        let config = &ctx.accounts.marketplace_config;
        let seeds: &[&[u8]] = &[
            b"marketplace-config",
            config.admin.as_ref(),
            &[config.bump],
        ];
        let signer_seeds: &[&[&[u8]]] = &[seeds];

        let transfer_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.escrow_nft_ata.to_account_info(),
                to: ctx.accounts.seller_nft_ata.to_account_info(),
                authority: ctx.accounts.marketplace_config.to_account_info(),
            },
            signer_seeds,
        );
        token::transfer(transfer_ctx, 1)?;

        let close_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            CloseAccount {
                account: ctx.accounts.escrow_nft_ata.to_account_info(),
                destination: ctx.accounts.seller.to_account_info(),
                authority: ctx.accounts.marketplace_config.to_account_info(),
            },
            signer_seeds,
        );
        token::close_account(close_ctx)?;

        Ok(())
    }

    pub fn buy_listing(ctx: Context<BuyListing>) -> Result<()> {
        let listing = &ctx.accounts.listing;
        let config = &ctx.accounts.marketplace_config;

        require!(
            ctx.accounts.buyer.key() != listing.seller,
            MarketplaceError::SelfPurchaseNotAllowed
        );

        let (seller_amount, fee_amount, royalty_amount) =
            calculate_payouts(listing.price_usdc, config.fee_bps, listing.royalty_bps)?;

        let buyer_to_seller = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.buyer_usdc_ata.to_account_info(),
                to: ctx.accounts.seller_usdc_ata.to_account_info(),
                authority: ctx.accounts.buyer.to_account_info(),
            },
        );
        token::transfer(buyer_to_seller, seller_amount)?;

        if fee_amount > 0 {
            let buyer_to_fee = CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.buyer_usdc_ata.to_account_info(),
                    to: ctx.accounts.fee_treasury_usdc_ata.to_account_info(),
                    authority: ctx.accounts.buyer.to_account_info(),
                },
            );
            token::transfer(buyer_to_fee, fee_amount)?;
        }

        if royalty_amount > 0 {
            let buyer_to_creator = CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.buyer_usdc_ata.to_account_info(),
                    to: ctx.accounts.creator_usdc_ata.to_account_info(),
                    authority: ctx.accounts.buyer.to_account_info(),
                },
            );
            token::transfer(buyer_to_creator, royalty_amount)?;
        }

        let seeds: &[&[u8]] = &[
            b"marketplace-config",
            config.admin.as_ref(),
            &[config.bump],
        ];
        let signer_seeds: &[&[&[u8]]] = &[seeds];

        let escrow_to_buyer = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.escrow_nft_ata.to_account_info(),
                to: ctx.accounts.buyer_nft_ata.to_account_info(),
                authority: ctx.accounts.marketplace_config.to_account_info(),
            },
            signer_seeds,
        );
        token::transfer(escrow_to_buyer, 1)?;

        let close_ctx = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            CloseAccount {
                account: ctx.accounts.escrow_nft_ata.to_account_info(),
                destination: ctx.accounts.seller.to_account_info(),
                authority: ctx.accounts.marketplace_config.to_account_info(),
            },
            signer_seeds,
        );
        token::close_account(close_ctx)?;

        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitializeMarketplace<'info> {
    #[account(
        init,
        payer = admin,
        space = 8 + MarketplaceConfig::INIT_SPACE,
        seeds = [b"marketplace-config", admin.key().as_ref()],
        bump
    )]
    pub marketplace_config: Account<'info, MarketplaceConfig>,
    #[account(mut)]
    pub admin: Signer<'info>,
    pub usdc_mint: Account<'info, Mint>,
    /// CHECK: validated by fee_treasury account constraints during settlement
    pub fee_treasury: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateMarketplace<'info> {
    #[account(
        mut,
        seeds = [b"marketplace-config", admin.key().as_ref()],
        bump = marketplace_config.bump,
        has_one = admin @ MarketplaceError::Unauthorized
    )]
    pub marketplace_config: Account<'info, MarketplaceConfig>,
    pub admin: Signer<'info>,
}

#[derive(Accounts)]
pub struct CreateListing<'info> {
    #[account(
        seeds = [b"marketplace-config", marketplace_config.admin.as_ref()],
        bump = marketplace_config.bump
    )]
    pub marketplace_config: Account<'info, MarketplaceConfig>,
    #[account(
        init,
        payer = seller,
        space = 8 + Listing::INIT_SPACE,
        seeds = [b"listing", nft_mint.key().as_ref()],
        bump
    )]
    pub listing: Account<'info, Listing>,
    #[account(
        init,
        payer = seller,
        associated_token::mint = nft_mint,
        associated_token::authority = marketplace_config
    )]
    pub escrow_nft_ata: Account<'info, TokenAccount>,
    #[account(mut)]
    pub seller: Signer<'info>,
    #[account(
        mut,
        associated_token::mint = nft_mint,
        associated_token::authority = seller,
        constraint = seller_nft_ata.amount == 1 @ MarketplaceError::InvalidNftAmount
    )]
    pub seller_nft_ata: Account<'info, TokenAccount>,
    /// CHECK: constrained during buy settlement via creator ATA authority checks
    pub creator: UncheckedAccount<'info>,
    pub nft_mint: Account<'info, Mint>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CancelListing<'info> {
    #[account(
        seeds = [b"marketplace-config", marketplace_config.admin.as_ref()],
        bump = marketplace_config.bump
    )]
    pub marketplace_config: Account<'info, MarketplaceConfig>,
    #[account(
        mut,
        close = seller,
        seeds = [b"listing", nft_mint.key().as_ref()],
        bump = listing.bump,
        has_one = seller @ MarketplaceError::Unauthorized,
        constraint = listing.is_active @ MarketplaceError::ListingNotActive
    )]
    pub listing: Account<'info, Listing>,
    #[account(
        mut,
        associated_token::mint = nft_mint,
        associated_token::authority = marketplace_config
    )]
    pub escrow_nft_ata: Account<'info, TokenAccount>,
    #[account(mut)]
    pub seller: Signer<'info>,
    #[account(
        mut,
        associated_token::mint = nft_mint,
        associated_token::authority = seller
    )]
    pub seller_nft_ata: Account<'info, TokenAccount>,
    pub nft_mint: Account<'info, Mint>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct BuyListing<'info> {
    #[account(
        seeds = [b"marketplace-config", marketplace_config.admin.as_ref()],
        bump = marketplace_config.bump
    )]
    pub marketplace_config: Account<'info, MarketplaceConfig>,
    #[account(
        mut,
        close = seller,
        seeds = [b"listing", nft_mint.key().as_ref()],
        bump = listing.bump,
        constraint = listing.is_active @ MarketplaceError::ListingNotActive
    )]
    pub listing: Account<'info, Listing>,
    #[account(
        mut,
        associated_token::mint = nft_mint,
        associated_token::authority = marketplace_config
    )]
    pub escrow_nft_ata: Account<'info, TokenAccount>,
    #[account(mut)]
    pub buyer: Signer<'info>,
    #[account(
        mut,
        constraint = seller.key() == listing.seller @ MarketplaceError::InvalidSeller
    )]
    /// CHECK: constrained to listing.seller
    pub seller: UncheckedAccount<'info>,
    #[account(
        constraint = creator.key() == listing.creator @ MarketplaceError::InvalidCreator
    )]
    /// CHECK: constrained to listing.creator
    pub creator: UncheckedAccount<'info>,
    #[account(
        constraint = fee_treasury.key() == marketplace_config.fee_treasury @ MarketplaceError::InvalidFeeTreasury
    )]
    /// CHECK: constrained to marketplace_config.fee_treasury
    pub fee_treasury: UncheckedAccount<'info>,
    #[account(
        mut,
        associated_token::mint = marketplace_config.usdc_mint,
        associated_token::authority = buyer
    )]
    pub buyer_usdc_ata: Account<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = marketplace_config.usdc_mint,
        associated_token::authority = seller
    )]
    pub seller_usdc_ata: Account<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = marketplace_config.usdc_mint,
        associated_token::authority = fee_treasury
    )]
    pub fee_treasury_usdc_ata: Account<'info, TokenAccount>,
    #[account(
        mut,
        associated_token::mint = marketplace_config.usdc_mint,
        associated_token::authority = creator
    )]
    pub creator_usdc_ata: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = buyer,
        associated_token::mint = nft_mint,
        associated_token::authority = buyer
    )]
    pub buyer_nft_ata: Account<'info, TokenAccount>,
    pub nft_mint: Account<'info, Mint>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[account]
#[derive(InitSpace)]
pub struct MarketplaceConfig {
    pub admin: Pubkey,
    pub usdc_mint: Pubkey,
    pub fee_treasury: Pubkey,
    pub fee_bps: u16,
    pub default_royalty_bps: u16,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Listing {
    pub seller: Pubkey,
    pub creator: Pubkey,
    pub nft_mint: Pubkey,
    pub price_usdc: u64,
    pub royalty_bps: u16,
    pub is_active: bool,
    pub bump: u8,
}

#[error_code]
pub enum MarketplaceError {
    #[msg("Unauthorized")]
    Unauthorized,
    #[msg("Invalid fee basis points")]
    InvalidFeeBps,
    #[msg("Invalid royalty basis points")]
    InvalidRoyaltyBps,
    #[msg("Invalid listing price")]
    InvalidPrice,
    #[msg("Listing is not active")]
    ListingNotActive,
    #[msg("Invalid NFT amount")]
    InvalidNftAmount,
    #[msg("Arithmetic overflow")]
    ArithmeticOverflow,
    #[msg("Invalid seller account")]
    InvalidSeller,
    #[msg("Invalid creator account")]
    InvalidCreator,
    #[msg("Invalid fee treasury account")]
    InvalidFeeTreasury,
    #[msg("Self purchase is not allowed")]
    SelfPurchaseNotAllowed,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn payout_math_matches_expected_bps() {
        let (seller, fee, royalty) = calculate_payouts(1_000_000, 200, 100).expect("payout calc");
        assert_eq!(fee, 20_000);
        assert_eq!(royalty, 10_000);
        assert_eq!(seller, 970_000);
    }

    #[test]
    fn payout_math_allows_zero_royalty() {
        let (seller, fee, royalty) = calculate_payouts(2_500_000, 200, 0).expect("payout calc");
        assert_eq!(fee, 50_000);
        assert_eq!(royalty, 0);
        assert_eq!(seller, 2_450_000);
    }

    #[test]
    fn payout_math_handles_small_price() {
        let (seller, fee, royalty) = calculate_payouts(1, 200, 100).expect("payout calc");
        assert_eq!(fee, 0);
        assert_eq!(royalty, 0);
        assert_eq!(seller, 1);
    }
}
