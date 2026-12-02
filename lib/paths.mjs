// Where things live. Everything is relative to the skill folder, so the skill works from any install location.
import path from "node:path";
import { fileURLToPath } from "node:url";
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const STAGE = path.join(ROOT, "stage");
export const ASSETS = path.join(ROOT, "assets");
export const FPS = 30;
export const W = 1080;
export const H = 1920;
