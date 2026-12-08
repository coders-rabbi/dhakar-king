// চালান: tsc && node build.mjs
import { readFileSync, writeFileSync } from "node:fs";
const js = readFileSync("dist/game.js", "utf8");
writeFileSync("Test-name.html", readFileSync("shell.html", "utf8").replace("/*GAME*/", () => js));
