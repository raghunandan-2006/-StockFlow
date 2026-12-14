import { argon2, createHash, randomBytes } from "node:crypto";

export const token = () => randomBytes(32).toString("base64url");
export const digest = (value: string) => createHash("sha256").update(value).digest();
export const csrfFor = (secret: string) => digest("csrf:" + secret).toString("base64url");
export const validToken = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{43}$/.test(value);
export const validLogin = (value: string) => /^[a-z0-9][a-z0-9._-]{2,63}$/.test(value);
export const validName = (value: string) =>
  value.length > 0 && value.length <= 80 && !/\p{Cc}/u.test(value);
export const uuid = (value: string) =>
  /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(value);
export function loginForms(password: string) {
  const lower = password.toLowerCase();
  return [lower, lower.replace(/[^a-z0-9]/g, "")] as const;
}
export function strong(password: string, login?: string) {
  const length = Array.from(password).length;
  const [lower, simple] = loginForms(password);
  return (
    length >= 15 &&
    length <= 128 &&
    password.trim().length >= 10 &&
    password.isWellFormed() &&
    new Set(password).size >= 5 &&
    lower !== login &&
    simple !== login &&
    !/^(?:password|stockflow|qwerty|letmein|welcome|1234567890|iloveyou)(?:password|[0-9])*$/i.test(
      simple,
    )
  );
}

const prefix = "$argon2id$v=19$m=19456,t=2,p=1$";
function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    argon2(
      "argon2id",
      {
        message: password,
        nonce: salt,
        memory: 19456,
        passes: 2,
        parallelism: 1,
        tagLength: 32,
      },
      (error, hash) => (error ? reject(error) : resolve(hash)),
    ),
  );
}
async function encode(password: string, salt: Buffer) {
  return (
    prefix +
    salt.toString("base64url") +
    "$" +
    (await derive(password, salt)).toString("base64url")
  );
}
export function hashPassword(password: string) {
  return encode(password, randomBytes(16));
}
// The locked SQL operation compares the candidate against the current credential.
// Spend one derivation even for unknown, invited or reset-pending employees.
export async function passwordCandidate(password: string, salt: string | null) {
  const known = salt !== null && /^[\w-]{22}$/.test(salt);
  const encoded = await encode(
    password,
    known ? Buffer.from(salt, "base64url") : randomBytes(16),
  );
  return known ? encoded : null;
}
