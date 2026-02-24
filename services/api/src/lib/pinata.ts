import { ApiError } from "./errors.js";

type PinataResponse = {
  IpfsHash?: string;
  cid?: string;
};

export type PinataPinnedAsset = {
  cid: string;
  ipfsUri: string;
  gatewayUrl: string;
};

function toGatewayUrl(base: string, cid: string): string {
  const normalizedBase = base.endsWith("/") ? base.slice(0, -1) : base;
  return `${normalizedBase}/${cid}`;
}

function extractCid(body: PinataResponse): string {
  const cid = body.IpfsHash ?? body.cid;
  if (!cid || cid.length < 10) {
    throw new ApiError(502, "PINATA_INVALID_RESPONSE", "Pinata response missing CID");
  }

  return cid;
}

export function isPinataEnabled(jwt: string): boolean {
  return jwt.trim().length > 0;
}

export async function pinFileBase64ToIpfs(input: {
  jwt: string;
  apiBaseUrl: string;
  gatewayBaseUrl: string;
  fileBase64: string;
  fileName: string;
  contentType: string;
}): Promise<PinataPinnedAsset> {
  const fileBytes = Buffer.from(input.fileBase64, "base64");

  const formData = new FormData();
  formData.append("file", new Blob([fileBytes], { type: input.contentType }), input.fileName);
  formData.append("pinataMetadata", JSON.stringify({ name: input.fileName }));

  const response = await fetch(`${input.apiBaseUrl}/pinning/pinFileToIPFS`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.jwt}`
    },
    body: formData
  });

  if (!response.ok) {
    throw new ApiError(502, "PINATA_UPLOAD_FAILED", `Pinata file upload failed (${response.status})`);
  }

  const body = (await response.json()) as PinataResponse;
  const cid = extractCid(body);

  return {
    cid,
    ipfsUri: `ipfs://${cid}`,
    gatewayUrl: toGatewayUrl(input.gatewayBaseUrl, cid)
  };
}

export async function pinJsonToIpfs(input: {
  jwt: string;
  apiBaseUrl: string;
  gatewayBaseUrl: string;
  name: string;
  content: Record<string, unknown>;
}): Promise<PinataPinnedAsset> {
  const response = await fetch(`${input.apiBaseUrl}/pinning/pinJSONToIPFS`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.jwt}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      pinataContent: input.content,
      pinataMetadata: { name: input.name }
    })
  });

  if (!response.ok) {
    throw new ApiError(502, "PINATA_UPLOAD_FAILED", `Pinata JSON upload failed (${response.status})`);
  }

  const body = (await response.json()) as PinataResponse;
  const cid = extractCid(body);

  return {
    cid,
    ipfsUri: `ipfs://${cid}`,
    gatewayUrl: toGatewayUrl(input.gatewayBaseUrl, cid)
  };
}
