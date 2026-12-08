import { createHmac, timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { WorkflowError } from "./errors.js";
export interface Actor {
  scope: string;
  id: string;
  demo: boolean;
  synthetic?: boolean;
}

export type Authenticate = (req: Request) => Promise<Actor>;
export function createAuthentication(
  key: string,
  verify?: (token: string) => Promise<string>,
) {
  const sign = (s: string) =>
    createHmac("sha256", key).update(s).digest("base64url");
  async function authenticate(req: Request): Promise<Actor> {
    const token = req.get("authorization")?.match(/^Bearer (\S+)$/)?.[1] ?? "";
    const match =
      /^(demo_[a-f0-9-]{36})\.(owner|finder)\.(\d{13})\.([\w-]{43})$/.exec(
        token,
      );
    if (match) {
      const [, scope, id, expires, signature] = match;
      if (
        Number(expires) > Date.now() &&
        timingSafeEqual(
          Buffer.from(signature),
          Buffer.from(sign(scope + "." + id + "." + expires)),
        )
      )
        return { scope, id, demo: true };
    } else if (token && verify) {
      try {
        return {
          scope: "campus",
          id: await verify(token),
          demo: false,
        };
      } catch {
        /* Invalid credentials */
      }
    }
    throw new WorkflowError(401, "Sign in or start an isolated demo.");
  }

  return { authenticate, sign };
}
