import { ApiError } from "./errors.js";

const STATUS_URL_PATTERN = /x\.com\/[A-Za-z0-9_]+\/status\/(\d+)/i;

type XUserLookupResponse = {
  data?: {
    id: string;
    username: string;
  };
};

type TweetLookupResponse = {
  data?: {
    id: string;
    text: string;
    author_id: string;
  };
};

export function extractTweetId(postUrl: string): string {
  const match = postUrl.match(STATUS_URL_PATTERN);
  if (!match?.[1]) {
    throw new ApiError(400, "INVALID_X_POST_URL", "Invalid X post URL format");
  }

  return match[1];
}

function normalizeHandle(rawHandle: string): string {
  const trimmed = rawHandle.trim().replace(/^@+/, "");
  if (!/^[A-Za-z0-9_]{1,15}$/.test(trimmed)) {
    throw new ApiError(400, "INVALID_X_HANDLE", "xHandle must be a valid X username");
  }

  return trimmed;
}

async function xGetJson<T>(input: {
  apiBaseUrl: string;
  bearerToken: string;
  path: string;
}): Promise<T> {
  const response = await fetch(`${input.apiBaseUrl}${input.path}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${input.bearerToken}`,
      "Content-Type": "application/json"
    }
  });

  if (!response.ok) {
    throw new ApiError(502, "X_API_ERROR", `X API lookup failed with status ${response.status}`);
  }

  return (await response.json()) as T;
}

export async function resolveXUserByHandle(input: {
  apiBaseUrl: string;
  bearerToken: string;
  xHandle: string;
}): Promise<{ xUserId: string; normalizedHandle: string }> {
  const normalizedHandle = normalizeHandle(input.xHandle);

  const body = await xGetJson<XUserLookupResponse>({
    apiBaseUrl: input.apiBaseUrl,
    bearerToken: input.bearerToken,
    path: `/2/users/by/username/${encodeURIComponent(normalizedHandle)}?user.fields=id,username`
  });

  if (!body.data?.id || !body.data.username) {
    throw new ApiError(400, "X_USER_NOT_FOUND", "X user could not be resolved from xHandle");
  }

  return {
    xUserId: body.data.id,
    normalizedHandle: body.data.username
  };
}

export async function verifyXClaim(input: {
  apiBaseUrl: string;
  bearerToken: string;
  postUrl: string;
  expectedXUserId: string;
  expectedClaimText: string;
}): Promise<{ tweetId: string; authorId: string }> {
  const tweetId = extractTweetId(input.postUrl);

  const body = await xGetJson<TweetLookupResponse>({
    apiBaseUrl: input.apiBaseUrl,
    bearerToken: input.bearerToken,
    path: `/2/tweets/${tweetId}?tweet.fields=author_id,text,created_at`
  });

  if (!body.data) {
    throw new ApiError(400, "X_POST_NOT_FOUND", "X post not found");
  }

  if (body.data.author_id !== input.expectedXUserId) {
    throw new ApiError(400, "X_AUTHOR_MISMATCH", "X post author does not match expected user");
  }

  if (!body.data.text.includes(input.expectedClaimText)) {
    throw new ApiError(400, "X_CLAIM_TEXT_MISMATCH", "X post does not contain required verification text");
  }

  return {
    tweetId,
    authorId: body.data.author_id
  };
}
