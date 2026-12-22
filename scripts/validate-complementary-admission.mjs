import path from "node:path";
import { validateRepositoryRegistry } from "./complementary-admission.mjs";
const result = validateRepositoryRegistry(path.resolve(import.meta.dirname,".."));
console.log(JSON.stringify(result));
