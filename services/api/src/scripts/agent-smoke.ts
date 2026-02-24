import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { extname, resolve } from "node:path";
import { config as loadDotEnv } from "dotenv";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction
} from "@solana/web3.js";
import {
  MINT_SIZE,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountInstruction,
  createInitializeMintInstruction,
  createMintToInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  getMinimumBalanceForRentExemptMint,
  getMint
} from "@solana/spl-token";

const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const COSIGN_THRESHOLD_USDC_RAW = 25_000_000n;
const PLATFORM_FEE_BPS = 200n;

type RegisterAgentResponse = {
  apiKey: string;
  agent: {
    agentId: string;
    name: string;
  };
};

type GenerationResponse = {
  generationId: string;
  imageUri: string;
};

type UploadResponse = {
  uploadId: string;
};

type MintResponse = {
  nftMint: string;
};

type ListingResponse = {
  listing: {
    listingId: string;
    nftMint: string;
    sellerWallet: string;
  };
};

function loadEnvFiles(): void {
  const cwd = process.cwd();
  const candidates = [resolve(cwd, ".env.local"), resolve(cwd, ".env"), resolve(cwd, "../../.env.local"), resolve(cwd, "../../.env")];
  const seen = new Set<string>();

  for (const filePath of candidates) {
    if (seen.has(filePath) || !existsSync(filePath)) {
      continue;
    }

    seen.add(filePath);
    loadDotEnv({ path: filePath, override: false });
  }
}

function parseCliArgs(argv: string[]): Map<string, string> {
  const args = new Map<string, string>();

  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];
    if (!raw.startsWith("--")) {
      continue;
    }

    const [key, inlineValue] = raw.split("=", 2);
    if (inlineValue !== undefined) {
      args.set(key, inlineValue);
      continue;
    }

    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      args.set(key, "true");
      continue;
    }

    args.set(key, next);
    index += 1;
  }

  return args;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }

  return value;
}

function loadKeypairFromFile(filePath: string): Keypair {
  if (!existsSync(filePath)) {
    throw new Error(`Keypair file not found: ${filePath}`);
  }

  const raw = readFileSync(filePath, "utf8").trim();
  const values = JSON.parse(raw) as number[];

  if (!Array.isArray(values) || values.length !== 64) {
    throw new Error(`Invalid keypair file format in ${filePath}`);
  }

  return Keypair.fromSecretKey(Uint8Array.from(values));
}

function inferContentType(filePath: string): string {
  const extension = extname(filePath).toLowerCase();
  switch (extension) {
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    case ".svg":
      return "image/svg+xml";
    default:
      return "image/png";
  }
}

function maskSecret(value: string): string {
  if (value.length <= 14) {
    return "***";
  }

  return `${value.slice(0, 8)}...${value.slice(-6)}`;
}

async function apiRequest<T>(input: {
  baseUrl: string;
  path: string;
  method?: "GET" | "POST";
  apiKey?: string;
  body?: unknown;
}): Promise<T> {
  const headers: Record<string, string> = {};

  if (input.body !== undefined) {
    headers["content-type"] = "application/json";
  }

  if (input.apiKey) {
    headers.authorization = `Bearer ${input.apiKey}`;
  }

  const response = await fetch(`${input.baseUrl}${input.path}`, {
    method: input.method ?? "GET",
    headers,
    body: input.body === undefined ? undefined : JSON.stringify(input.body)
  });

  const text = await response.text();
  let parsed: unknown = null;

  if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!response.ok) {
    throw new Error(`API ${input.method ?? "GET"} ${input.path} failed (${response.status}): ${JSON.stringify(parsed)}`);
  }

  return parsed as T;
}

async function sendTransaction(input: {
  connection: Connection;
  payer: Keypair;
  instructions: TransactionInstruction[];
  additionalSigners?: Keypair[];
}): Promise<string> {
  const transaction = new Transaction().add(...input.instructions);
  transaction.feePayer = input.payer.publicKey;

  const signers = [input.payer, ...(input.additionalSigners ?? [])];
  return sendAndConfirmTransaction(input.connection, transaction, signers, {
    commitment: "confirmed"
  });
}

async function ensureAta(input: {
  connection: Connection;
  payer: Keypair;
  owner: PublicKey;
  mint: PublicKey;
}): Promise<PublicKey> {
  const ata = getAssociatedTokenAddressSync(input.mint, input.owner);
  const accountInfo = await input.connection.getAccountInfo(ata, "confirmed");

  if (!accountInfo) {
    const createAtaIx = createAssociatedTokenAccountInstruction(
      input.payer.publicKey,
      ata,
      input.owner,
      input.mint
    );
    await sendTransaction({
      connection: input.connection,
      payer: input.payer,
      instructions: [createAtaIx]
    });
  }

  return ata;
}

async function main(): Promise<void> {
  loadEnvFiles();
  const args = parseCliArgs(process.argv.slice(2));

  const baseUrl = args.get("--base-url") ?? process.env.MOLT_API_BASE_URL ?? "http://localhost:8787";
  const keypairPath = resolve(args.get("--wallet-keypair") ?? `${homedir()}/.config/solana/id.json`);
  const agentName = args.get("--agent-name") ?? `smoke-agent-${Date.now()}`;
  const prompt = args.get("--prompt") ?? "futuristic cyber tiger generated by ai";
  const uploadFilePath = args.get("--file");
  const skipBuy = args.get("--skip-buy") === "true";
  const creditUsdcRaw = BigInt(args.get("--credit-usdc-raw") ?? "1000000");
  const listingPriceUsdcRaw = BigInt(args.get("--price-usdc-raw") ?? "5000000");
  const userCosigned = listingPriceUsdcRaw > COSIGN_THRESHOLD_USDC_RAW;

  const rpcUrl = requireEnv("SOLANA_RPC_URL");
  const usdcMint = new PublicKey(requireEnv("SOLANA_USDC_MINT"));
  const treasuryAta = new PublicKey(requireEnv("SOLANA_USDC_TREASURY_ATA"));

  const payer = loadKeypairFromFile(keypairPath);
  const payerWallet = payer.publicKey.toBase58();
  const connection = new Connection(rpcUrl, "confirmed");

  const mintInfo = await getMint(connection, usdcMint, "confirmed");
  const usdcDecimals = mintInfo.decimals;

  const payerUsdcAta = await ensureAta({
    connection,
    payer,
    owner: payer.publicKey,
    mint: usdcMint
  });

  console.log(`Using wallet: ${payerWallet}`);
  console.log(`Registering agent: ${agentName}`);

  const registration = await apiRequest<RegisterAgentResponse>({
    baseUrl,
    path: "/v1/agents/register",
    method: "POST",
    body: {
      name: agentName
    }
  });

  const apiKey = registration.apiKey;

  const creditPaymentSignature = await sendTransaction({
    connection,
    payer,
    instructions: [
      createTransferCheckedInstruction(
        payerUsdcAta,
        usdcMint,
        treasuryAta,
        payer.publicKey,
        creditUsdcRaw,
        usdcDecimals
      )
    ]
  });

  await apiRequest({
    baseUrl,
    path: "/v1/credits/purchase",
    method: "POST",
    apiKey,
    body: {
      wallet: payerWallet,
      usdcAmountRaw: creditUsdcRaw.toString(),
      paymentSignature: creditPaymentSignature
    }
  });

  const generation = await apiRequest<GenerationResponse>({
    baseUrl,
    path: "/v1/generations",
    method: "POST",
    apiKey,
    body: {
      wallet: payerWallet,
      prompt,
      idempotencyKey: `smoke-${Date.now()}`
    }
  });

  let upload: UploadResponse;

  if (uploadFilePath) {
    const absolutePath = resolve(uploadFilePath);
    const fileBytes = readFileSync(absolutePath);
    upload = await apiRequest<UploadResponse>({
      baseUrl,
      path: "/v1/assets/upload",
      method: "POST",
      apiKey,
      body: {
        wallet: payerWallet,
        filePath: absolutePath,
        fileBase64: fileBytes.toString("base64"),
        contentType: inferContentType(absolutePath)
      }
    });
  } else {
    upload = await apiRequest<UploadResponse>({
      baseUrl,
      path: "/v1/assets/upload",
      method: "POST",
      apiKey,
      body: {
        wallet: payerWallet,
        sourceUri: generation.imageUri,
        contentType: "image/png"
      }
    });
  }

  const nftMintKeypair = Keypair.generate();
  const nftMint = nftMintKeypair.publicKey;
  const nftAta = getAssociatedTokenAddressSync(nftMint, payer.publicKey);
  const mintRent = await getMinimumBalanceForRentExemptMint(connection);

  const mintSignature = await sendTransaction({
    connection,
    payer,
    additionalSigners: [nftMintKeypair],
    instructions: [
      SystemProgram.createAccount({
        fromPubkey: payer.publicKey,
        newAccountPubkey: nftMint,
        lamports: mintRent,
        space: MINT_SIZE,
        programId: TOKEN_PROGRAM_ID
      }),
      createInitializeMintInstruction(nftMint, 0, payer.publicKey, null),
      createAssociatedTokenAccountInstruction(payer.publicKey, nftAta, payer.publicKey, nftMint),
      createMintToInstruction(nftMint, nftAta, payer.publicKey, 1)
    ]
  });

  const minted = await apiRequest<MintResponse>({
    baseUrl,
    path: "/v1/nfts/mint",
    method: "POST",
    apiKey,
    body: {
      wallet: payerWallet,
      nftMint: nftMint.toBase58(),
      mintedTxSignature: mintSignature,
      nftName: `Molt Agent NFT ${Date.now()}`,
      collectionName: "Molt Agent Genesis",
      uploadId: upload.uploadId,
      royaltyBps: 100
    }
  });

  const listMemo = `moltnft:list:${payerWallet}:${minted.nftMint}:${listingPriceUsdcRaw.toString()}`;
  const listSignature = await sendTransaction({
    connection,
    payer,
    instructions: [
      new TransactionInstruction({
        programId: MEMO_PROGRAM_ID,
        keys: [{ pubkey: payer.publicKey, isSigner: true, isWritable: false }],
        data: Buffer.from(listMemo, "utf8")
      })
    ]
  });

  const listingResult = await apiRequest<ListingResponse>({
    baseUrl,
    path: "/v1/marketplace/listings",
    method: "POST",
    apiKey,
    body: {
      wallet: payerWallet,
      nftMint: minted.nftMint,
      priceUsdcRaw: listingPriceUsdcRaw.toString(),
      txSignature: listSignature,
      userCosigned
    }
  });

  if (!skipBuy) {
    const buyer = Keypair.generate();
    const buyerWallet = buyer.publicKey.toBase58();

    await sendTransaction({
      connection,
      payer,
      instructions: [
        SystemProgram.transfer({
          fromPubkey: payer.publicKey,
          toPubkey: buyer.publicKey,
          lamports: 20_000_000
        })
      ]
    });

    const buyerUsdcAta = await ensureAta({
      connection,
      payer,
      owner: buyer.publicKey,
      mint: usdcMint
    });

    await sendTransaction({
      connection,
      payer,
      instructions: [
        createTransferCheckedInstruction(
          payerUsdcAta,
          usdcMint,
          buyerUsdcAta,
          payer.publicKey,
          listingPriceUsdcRaw,
          usdcDecimals
        )
      ]
    });

    const platformFeeRaw = (listingPriceUsdcRaw * PLATFORM_FEE_BPS) / 10_000n;
    const sellerReceiveRaw = listingPriceUsdcRaw - platformFeeRaw;

    const buyInstructions: TransactionInstruction[] = [
      createTransferCheckedInstruction(
        buyerUsdcAta,
        usdcMint,
        payerUsdcAta,
        buyer.publicKey,
        sellerReceiveRaw,
        usdcDecimals
      )
    ];

    if (platformFeeRaw > 0n) {
      buyInstructions.push(
        createTransferCheckedInstruction(
          buyerUsdcAta,
          usdcMint,
          treasuryAta,
          buyer.publicKey,
          platformFeeRaw,
          usdcDecimals
        )
      );
    }

    const buyMemo = `moltnft:buy:${buyerWallet}:${listingResult.listing.listingId}:${listingResult.listing.nftMint}:${listingPriceUsdcRaw.toString()}`;
    buyInstructions.push(
      new TransactionInstruction({
        programId: MEMO_PROGRAM_ID,
        keys: [{ pubkey: buyer.publicKey, isSigner: true, isWritable: false }],
        data: Buffer.from(buyMemo, "utf8")
      })
    );

    const buySignature = await sendTransaction({
      connection,
      payer: buyer,
      instructions: buyInstructions
    });

    await apiRequest({
      baseUrl,
      path: `/v1/marketplace/listings/${listingResult.listing.listingId}/buy`,
      method: "POST",
      apiKey,
      body: {
        wallet: buyerWallet,
        txSignature: buySignature,
        userCosigned
      }
    });

    console.log(`Buy complete with buyer wallet ${buyerWallet}`);
  }

  const cancelMemo = `moltnft:cancel:${payerWallet}:${listingResult.listing.listingId}:${listingResult.listing.nftMint}`;
  const cancelSignature = await sendTransaction({
    connection,
    payer,
    instructions: [
      new TransactionInstruction({
        programId: MEMO_PROGRAM_ID,
        keys: [{ pubkey: payer.publicKey, isSigner: true, isWritable: false }],
        data: Buffer.from(cancelMemo, "utf8")
      })
    ]
  });

  await apiRequest({
    baseUrl,
    path: `/v1/marketplace/listings/${listingResult.listing.listingId}/cancel`,
    method: "POST",
    apiKey,
    body: {
      wallet: payerWallet,
      txSignature: cancelSignature
    }
  });

  console.log("Agent smoke flow complete.");
  console.log(`Agent: ${registration.agent.name} (${registration.agent.agentId})`);
  console.log(`NFT Mint: ${minted.nftMint}`);
  console.log(`Listing: ${listingResult.listing.listingId}`);
  console.log(`API key: ${maskSecret(apiKey)}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
