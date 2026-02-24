import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { expect } from "chai";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createMint,
  getAccount,
  getAssociatedTokenAddressSync,
  getOrCreateAssociatedTokenAccount,
  mintTo
} from "@solana/spl-token";
import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  type Connection
} from "@solana/web3.js";

const FEE_BPS = 200;
const ROYALTY_BPS = 100;
const PRICE_USDC = 1_000_000;

describe("marketplace", () => {
  let provider: anchor.AnchorProvider;
  let program: Program;

  before(function () {
    if (!process.env.ANCHOR_PROVIDER_URL || !process.env.ANCHOR_WALLET) {
      this.skip();
      return;
    }

    provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);
    program = anchor.workspace.Marketplace as Program;
  });

  async function airdrop(connection: Connection, wallet: PublicKey, amountSol = 2): Promise<void> {
    const signature = await connection.requestAirdrop(wallet, amountSol * LAMPORTS_PER_SOL);
    const latest = await connection.getLatestBlockhash();
    await connection.confirmTransaction({
      signature,
      ...latest
    });
  }

  async function setupMarketplace() {
    const admin = Keypair.generate();
    const seller = Keypair.generate();
    const creator = Keypair.generate();
    const buyer = Keypair.generate();
    const feeTreasury = Keypair.generate();

    await airdrop(provider.connection, admin.publicKey);
    await airdrop(provider.connection, seller.publicKey);
    await airdrop(provider.connection, creator.publicKey);
    await airdrop(provider.connection, buyer.publicKey);
    await airdrop(provider.connection, feeTreasury.publicKey);

    const usdcMint = await createMint(
      provider.connection,
      admin,
      admin.publicKey,
      null,
      6
    );

    const nftMint = await createMint(
      provider.connection,
      seller,
      seller.publicKey,
      null,
      0
    );

    const sellerNftAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      seller,
      nftMint,
      seller.publicKey
    );
    await mintTo(provider.connection, seller, nftMint, sellerNftAta.address, seller.publicKey, 1);

    const buyerUsdcAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      buyer,
      usdcMint,
      buyer.publicKey
    );
    await mintTo(provider.connection, admin, usdcMint, buyerUsdcAta.address, admin.publicKey, 10_000_000);

    const sellerUsdcAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      seller,
      usdcMint,
      seller.publicKey
    );

    const feeTreasuryUsdcAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      feeTreasury,
      usdcMint,
      feeTreasury.publicKey
    );

    const creatorUsdcAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      creator,
      usdcMint,
      creator.publicKey
    );

    const [marketplaceConfig] = PublicKey.findProgramAddressSync(
      [Buffer.from("marketplace-config"), admin.publicKey.toBuffer()],
      program.programId
    );

    await program.methods
      .initializeMarketplace(FEE_BPS, ROYALTY_BPS)
      .accounts({
        marketplaceConfig,
        admin: admin.publicKey,
        usdcMint,
        feeTreasury: feeTreasury.publicKey,
        systemProgram: SystemProgram.programId
      })
      .signers([admin])
      .rpc();

    const [listing] = PublicKey.findProgramAddressSync(
      [Buffer.from("listing"), nftMint.toBuffer()],
      program.programId
    );

    const escrowNftAta = getAssociatedTokenAddressSync(nftMint, marketplaceConfig, true);
    const buyerNftAta = getAssociatedTokenAddressSync(nftMint, buyer.publicKey);

    return {
      seller,
      creator,
      buyer,
      feeTreasury,
      nftMint,
      marketplaceConfig,
      listing,
      escrowNftAta,
      buyerNftAta,
      sellerNftAta: sellerNftAta.address,
      buyerUsdcAta: buyerUsdcAta.address,
      sellerUsdcAta: sellerUsdcAta.address,
      feeTreasuryUsdcAta: feeTreasuryUsdcAta.address,
      creatorUsdcAta: creatorUsdcAta.address
    };
  }

  it("lists and cancels an NFT", async () => {
    const fixture = await setupMarketplace();

    await program.methods
      .createListing(new anchor.BN(PRICE_USDC), ROYALTY_BPS)
      .accounts({
        marketplaceConfig: fixture.marketplaceConfig,
        listing: fixture.listing,
        escrowNftAta: fixture.escrowNftAta,
        seller: fixture.seller.publicKey,
        sellerNftAta: fixture.sellerNftAta,
        creator: fixture.creator.publicKey,
        nftMint: fixture.nftMint,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId
      })
      .signers([fixture.seller])
      .rpc();

    const escrowAccount = await getAccount(provider.connection, fixture.escrowNftAta);
    expect(Number(escrowAccount.amount)).to.equal(1);

    await program.methods
      .cancelListing()
      .accounts({
        marketplaceConfig: fixture.marketplaceConfig,
        listing: fixture.listing,
        escrowNftAta: fixture.escrowNftAta,
        seller: fixture.seller.publicKey,
        sellerNftAta: fixture.sellerNftAta,
        nftMint: fixture.nftMint,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID
      })
      .signers([fixture.seller])
      .rpc();

    const sellerNftAccount = await getAccount(provider.connection, fixture.sellerNftAta);
    expect(Number(sellerNftAccount.amount)).to.equal(1);

    const listingInfo = await provider.connection.getAccountInfo(fixture.listing);
    expect(listingInfo).to.equal(null);
  });

  it("settles buy with fee and royalty split", async () => {
    const fixture = await setupMarketplace();

    await program.methods
      .createListing(new anchor.BN(PRICE_USDC), ROYALTY_BPS)
      .accounts({
        marketplaceConfig: fixture.marketplaceConfig,
        listing: fixture.listing,
        escrowNftAta: fixture.escrowNftAta,
        seller: fixture.seller.publicKey,
        sellerNftAta: fixture.sellerNftAta,
        creator: fixture.creator.publicKey,
        nftMint: fixture.nftMint,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId
      })
      .signers([fixture.seller])
      .rpc();

    const buyerBefore = await getAccount(provider.connection, fixture.buyerUsdcAta);
    const sellerBefore = await getAccount(provider.connection, fixture.sellerUsdcAta);
    const feeBefore = await getAccount(provider.connection, fixture.feeTreasuryUsdcAta);
    const creatorBefore = await getAccount(provider.connection, fixture.creatorUsdcAta);

    await program.methods
      .buyListing()
      .accounts({
        marketplaceConfig: fixture.marketplaceConfig,
        listing: fixture.listing,
        escrowNftAta: fixture.escrowNftAta,
        buyer: fixture.buyer.publicKey,
        seller: fixture.seller.publicKey,
        creator: fixture.creator.publicKey,
        feeTreasury: fixture.feeTreasury.publicKey,
        buyerUsdcAta: fixture.buyerUsdcAta,
        sellerUsdcAta: fixture.sellerUsdcAta,
        feeTreasuryUsdcAta: fixture.feeTreasuryUsdcAta,
        creatorUsdcAta: fixture.creatorUsdcAta,
        buyerNftAta: fixture.buyerNftAta,
        nftMint: fixture.nftMint,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId
      })
      .signers([fixture.buyer])
      .rpc();

    const buyerAfter = await getAccount(provider.connection, fixture.buyerUsdcAta);
    const sellerAfter = await getAccount(provider.connection, fixture.sellerUsdcAta);
    const feeAfter = await getAccount(provider.connection, fixture.feeTreasuryUsdcAta);
    const creatorAfter = await getAccount(provider.connection, fixture.creatorUsdcAta);
    const buyerNftAfter = await getAccount(provider.connection, fixture.buyerNftAta);

    const buyerDelta = Number(buyerBefore.amount - buyerAfter.amount);
    const sellerDelta = Number(sellerAfter.amount - sellerBefore.amount);
    const feeDelta = Number(feeAfter.amount - feeBefore.amount);
    const creatorDelta = Number(creatorAfter.amount - creatorBefore.amount);

    expect(buyerDelta).to.equal(PRICE_USDC);
    expect(sellerDelta).to.equal(970_000);
    expect(feeDelta).to.equal(20_000);
    expect(creatorDelta).to.equal(10_000);
    expect(Number(buyerNftAfter.amount)).to.equal(1);

    const listingInfo = await provider.connection.getAccountInfo(fixture.listing);
    expect(listingInfo).to.equal(null);
  });
});
