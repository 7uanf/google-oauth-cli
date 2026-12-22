// node test/late-signin.mjs — usa Chrome instalado en modo headless (sin ventanas).
// Prueba de open(): la "consola" carga con texto y redirige al login 3 s después (por JS); el "login"
// se completa solo a los 2 s y vuelve. Esperado: open() detecta el login, espera y termina en la consola.
import http from "node:http";
import { chromium } from "playwright-core";
import { open } from "../lib/ui.mjs";
let signedIn = false;
const filler = "x".repeat(600);
const srv = http.createServer((req, res) => {
  res.setHeader("content-type", "text/html");
  if (req.url.startsWith("/accounts.google.com")) {
    res.end(`<p>Correo electrónico o teléfono ${filler}</p><script>setTimeout(()=>{fetch('/signin-done').then(()=>location.href='/console')},2000)</script>`);
  } else if (req.url === "/signin-done") { signedIn = true; res.end("ok"); }
  else if (signedIn) res.end(`<p>CONSOLE-READY URI ${filler}</p>`);
  else res.end(`<p>loading</p><script>setTimeout(()=>location.href="/accounts.google.com/signin",3000)</script>`);
}).listen(0);
const base = `http://127.0.0.1:${srv.address().port}`;
process.env.GAUTH_SIGNIN_WAIT = "20";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
let result;
try {
  // ready personalizado (como en clients.mjs): el caso que antes se agotaba a los 45 s.
  await open(page, `${base}/console`, { ready: () => /URI/.test(document.body.innerText) });
  const text = await page.evaluate(() => document.body.innerText);
  result = text.includes("CONSOLE-READY") && signedIn ? "PASS custom-ready" : `FAIL: ${text.slice(0, 60)}`;
} catch (e) { result = `FAIL: ${e.message}`; }
console.log(result);
if (!result.startsWith("PASS")) process.exitCode = 1;
// Caso 2: sin sesión nunca → debe dar SIGN_IN_REQUIRED (no "la consola no terminó de cargar").
signedIn = false;
process.env.GAUTH_SIGNIN_WAIT = "3";
const srv2page = await browser.newPage();
await srv2page.route("**/signin-done", (r) => r.abort());
try { await open(srv2page, `${base}/console`); console.log("FAIL: no lanzó"); process.exitCode = 1; }
catch (e) { if (e.code === "SIGN_IN_REQUIRED") console.log("PASS sign-in-required"); else { console.log(`FAIL: ${e.code} ${e.message}`); process.exitCode = 1; } }
await browser.close(); srv.close();
