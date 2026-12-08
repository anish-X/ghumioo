import "server-only";
import { readFoundationConfig } from "./environment-config";

export function foundationConfig() {
  return readFoundationConfig(process.env);
}
