import { Connection, PublicKey } from "@solana/web3.js";

const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

function getKeyString(accountKey: unknown): string {
  if (typeof accountKey === "string") {
    return accountKey;
  }

  if (accountKey && typeof accountKey === "object" && "pubkey" in accountKey) {
    const value = (accountKey as { pubkey: PublicKey | string }).pubkey;
    return typeof value === "string" ? value : value.toBase58();
  }

  return "";
}

function isSigner(accountKey: unknown): boolean {
  if (!accountKey || typeof accountKey !== "object") {
    return false;
  }

  if (!("signer" in accountKey)) {
    return false;
  }

  return Boolean((accountKey as { signer?: boolean }).signer);
}

function getInstructionProgramId(instruction: unknown): string {
  if (!instruction || typeof instruction !== "object") {
    return "";
  }

  if ("programId" in instruction) {
    const value = (instruction as { programId: PublicKey | string }).programId;
    return typeof value === "string" ? value : value.toBase58();
  }

  if ("program" in instruction && typeof (instruction as { program?: unknown }).program === "string") {
    return (instruction as { program: string }).program;
  }

  return "";
}

function getParsedInstructionMemo(instruction: unknown): string | null {
  if (!instruction || typeof instruction !== "object") {
    return null;
  }

  if ("parsed" in instruction) {
    const parsed = (instruction as { parsed?: unknown }).parsed;

    if (typeof parsed === "string") {
      return parsed;
    }

    if (parsed && typeof parsed === "object") {
      if ("memo" in parsed && typeof (parsed as { memo?: unknown }).memo === "string") {
        return (parsed as { memo: string }).memo;
      }

      if ("info" in parsed) {
        const info = (parsed as { info?: unknown }).info;

        if (typeof info === "string") {
          return info;
        }

        if (info && typeof info === "object" && "memo" in info && typeof (info as { memo?: unknown }).memo === "string") {
          return (info as { memo: string }).memo;
        }
      }
    }
  }

  return null;
}

function sumOwnerTokenBalance(
  balances: Array<{ mint: string; owner?: string; uiTokenAmount: { amount: string } }> | null | undefined,
  owner: string,
  mint: string
): bigint {
  return (balances ?? []).reduce((acc, entry) => {
    if (entry.mint !== mint || entry.owner !== owner) {
      return acc;
    }

    return acc + BigInt(entry.uiTokenAmount.amount);
  }, 0n);
}

export type VerifyWalletTransactionInput = {
  rpcUrl: string;
  signature: string;
  signerWallet: string;
  requiredProgramId?: string;
  requiredAccounts?: string[];
  requiredMemoPrefix?: string;
};

export async function verifyWalletTransaction(input: VerifyWalletTransactionInput): Promise<boolean> {
  try {
    const connection = new Connection(input.rpcUrl, "confirmed");
    const tx = await connection.getParsedTransaction(input.signature, {
      maxSupportedTransactionVersion: 0,
      commitment: "confirmed"
    });

    if (!tx || !tx.meta || tx.meta.err) {
      return false;
    }

    const signerWallet = new PublicKey(input.signerWallet).toBase58();
    const requiredProgramId = input.requiredProgramId ? new PublicKey(input.requiredProgramId).toBase58() : null;
    const requiredAccounts = (input.requiredAccounts ?? []).map((value) => new PublicKey(value).toBase58());

    const accountKeys = tx.transaction.message.accountKeys;
    const accountKeySet = new Set(accountKeys.map((key) => getKeyString(key)));

    const signerMatch = accountKeys.some((key) => {
      return getKeyString(key) === signerWallet && isSigner(key);
    });

    if (!signerMatch) {
      return false;
    }

    if (requiredProgramId) {
      const hasProgram = tx.transaction.message.instructions.some((instruction) => {
        return getInstructionProgramId(instruction) === requiredProgramId;
      });

      if (!hasProgram) {
        return false;
      }
    }

    for (const requiredAccount of requiredAccounts) {
      if (!accountKeySet.has(requiredAccount)) {
        return false;
      }
    }

    if (input.requiredMemoPrefix) {
      const requiredMemoPrefix = input.requiredMemoPrefix;
      const hasRequiredMemo = tx.transaction.message.instructions.some((instruction) => {
        if (getInstructionProgramId(instruction) !== MEMO_PROGRAM_ID) {
          return false;
        }

        const memo = getParsedInstructionMemo(instruction);
        if (!memo) {
          return false;
        }

        return memo.startsWith(requiredMemoPrefix);
      });

      if (!hasRequiredMemo) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

export type VerifyUsdcPaymentInput = {
  rpcUrl: string;
  signature: string;
  payerWallet: string;
  usdcMint: string;
  treasuryAta: string;
  expectedAmountRaw: bigint;
};

export async function verifyUsdcPayment(input: VerifyUsdcPaymentInput): Promise<boolean> {
  try {
    const connection = new Connection(input.rpcUrl, "confirmed");
    const tx = await connection.getParsedTransaction(input.signature, {
      maxSupportedTransactionVersion: 0,
      commitment: "confirmed"
    });

    if (!tx || !tx.meta || tx.meta.err) {
      return false;
    }

    const payerWallet = new PublicKey(input.payerWallet).toBase58();
    const treasuryAta = new PublicKey(input.treasuryAta).toBase58();
    const usdcMint = new PublicKey(input.usdcMint).toBase58();

    const accountKeys = tx.transaction.message.accountKeys;
    const signerMatch = accountKeys.some((key) => {
      return getKeyString(key) === payerWallet && isSigner(key);
    });

    if (!signerMatch) {
      return false;
    }

    const treasuryIndex = accountKeys.findIndex((key) => getKeyString(key) === treasuryAta);
    if (treasuryIndex < 0) {
      return false;
    }

    const preTreasury = tx.meta.preTokenBalances?.find(
      (entry) => entry.accountIndex === treasuryIndex && entry.mint === usdcMint
    );
    const postTreasury = tx.meta.postTokenBalances?.find(
      (entry) => entry.accountIndex === treasuryIndex && entry.mint === usdcMint
    );

    const preTreasuryAmount = BigInt(preTreasury?.uiTokenAmount.amount ?? "0");
    const postTreasuryAmount = BigInt(postTreasury?.uiTokenAmount.amount ?? "0");
    const treasuryDelta = postTreasuryAmount - preTreasuryAmount;

    const payerPreTotal = sumOwnerTokenBalance(tx.meta.preTokenBalances, payerWallet, usdcMint);
    const payerPostTotal = sumOwnerTokenBalance(tx.meta.postTokenBalances, payerWallet, usdcMint);

    const payerDelta = payerPreTotal - payerPostTotal;

    return treasuryDelta >= input.expectedAmountRaw && payerDelta >= input.expectedAmountRaw;
  } catch {
    return false;
  }
}

export type VerifyUsdcSettlementInput = {
  rpcUrl: string;
  signature: string;
  buyerWallet: string;
  sellerWallet: string;
  usdcMint: string;
  treasuryAta: string;
  expectedBuyerSpendRaw: bigint;
  expectedSellerReceiveRaw: bigint;
  expectedTreasuryFeeRaw: bigint;
};

export async function verifyUsdcSettlement(input: VerifyUsdcSettlementInput): Promise<boolean> {
  try {
    const connection = new Connection(input.rpcUrl, "confirmed");
    const tx = await connection.getParsedTransaction(input.signature, {
      maxSupportedTransactionVersion: 0,
      commitment: "confirmed"
    });

    if (!tx || !tx.meta || tx.meta.err) {
      return false;
    }

    const buyerWallet = new PublicKey(input.buyerWallet).toBase58();
    const sellerWallet = new PublicKey(input.sellerWallet).toBase58();
    const treasuryAta = new PublicKey(input.treasuryAta).toBase58();
    const usdcMint = new PublicKey(input.usdcMint).toBase58();

    const accountKeys = tx.transaction.message.accountKeys;
    const signerMatch = accountKeys.some((key) => {
      return getKeyString(key) === buyerWallet && isSigner(key);
    });

    if (!signerMatch) {
      return false;
    }

    const treasuryIndex = accountKeys.findIndex((key) => getKeyString(key) === treasuryAta);
    if (treasuryIndex < 0) {
      return false;
    }

    const preTreasury = tx.meta.preTokenBalances?.find(
      (entry) => entry.accountIndex === treasuryIndex && entry.mint === usdcMint
    );
    const postTreasury = tx.meta.postTokenBalances?.find(
      (entry) => entry.accountIndex === treasuryIndex && entry.mint === usdcMint
    );

    const preTreasuryAmount = BigInt(preTreasury?.uiTokenAmount.amount ?? "0");
    const postTreasuryAmount = BigInt(postTreasury?.uiTokenAmount.amount ?? "0");
    const treasuryDelta = postTreasuryAmount - preTreasuryAmount;

    const buyerPreTotal = sumOwnerTokenBalance(tx.meta.preTokenBalances, buyerWallet, usdcMint);
    const buyerPostTotal = sumOwnerTokenBalance(tx.meta.postTokenBalances, buyerWallet, usdcMint);
    const sellerPreTotal = sumOwnerTokenBalance(tx.meta.preTokenBalances, sellerWallet, usdcMint);
    const sellerPostTotal = sumOwnerTokenBalance(tx.meta.postTokenBalances, sellerWallet, usdcMint);

    const buyerSpend = buyerPreTotal - buyerPostTotal;
    const sellerReceive = sellerPostTotal - sellerPreTotal;

    return (
      buyerSpend >= input.expectedBuyerSpendRaw &&
      sellerReceive >= input.expectedSellerReceiveRaw &&
      treasuryDelta >= input.expectedTreasuryFeeRaw
    );
  } catch {
    return false;
  }
}
