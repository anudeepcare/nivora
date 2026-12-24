import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { providerSymbol } from "../lib/provider-symbol.ts";
import { logoImage } from "../lib/logo-image.ts";
import { inlineLogo, eodLogoUrl, maxLogoBytes } from "../lib/logo-policy.ts";
import { normalizeEodFundamentals } from "../lib/eodhd-normalize.ts";

const path = "img/logos/US/CBRS.png";
const absolute = "https://eodhd.com/" + path;
const png = readFileSync("public/logos/CBRS.png");
const dataUrl = "data:image/png;base64," + png.toString("base64");
const image = (body = png, type = "image/png") =>
  new Response(body, { headers: { "content-type": type } });
function transpile(text) {
  return ts.transpileModule(text, {
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
}

test("The shared logo renders locally for the affected companies and qualified US aliases", () => {
  const source = readFileSync("components/Ui.tsx", "utf8");
  const text = source.slice(
    source.indexOf("const logos:"),
    source.indexOf("export function Help("),
  );
  const exports = {};
  new Function(
    "React",
    "exports",
    "useState",
    "useEffect",
    "providerSymbol",
    transpile(text),
  )(React, exports, React.useState, React.useEffect, providerSymbol);
  const render = (symbol) =>
    renderToStaticMarkup(React.createElement(exports.SecurityLogo, { symbol }));
  for (const [symbol, asset] of [
    ["CBRS", "CBRS.png"],
    ["MP", "MP.png"],
    ["KTOS", "KTOS.png"],
    ["NASDAQ:cbrs", "CBRS.png"],
    ["$fps.us", "FPS.png"],
    ["CRDO", "CRDO.png"],
    ["MU", "MU.png"],
    ["GOOG", "GOOGL.svg"],
    ["HIMS", "HIMS.png"],
  ]) {
    const html = render(symbol);
    assert.ok(html.includes('src="/logos/' + asset + '"'), symbol);
    assert.ok(readFileSync("public/logos/" + asset).length > 100);
    assert.doesNotMatch(html, /ticker-monogram/);
  }
  assert.match(render("HIMS.US"), /logo-dark/);
  for (const symbol of ["FPS.TO", "ZZZZ", "LSE:CBRS"]) {
    assert.doesNotMatch(render(symbol), /<img/);
    assert.match(render(symbol), /ticker-monogram/);
  }
});
test("Images derive from a verified profile, including bare and root-relative paths", () => {
  const profile = (value, code = "CBRS") =>
    normalizeEodFundamentals(
      "CBRS",
      {
        General: {
          Code: code,
          Exchange: "NASDAQ",
          CurrencyCode: "USD",
          LogoURL: value,
        },
      },
      "2026-12-23T12:00:00Z",
    );
  for (const value of [path, "/" + path, absolute, " " + absolute + " "]) {
    assert.equal(profile(value).company.logoUrl, absolute);
  }
  assert.throws(() => profile(absolute, "OTHER"), /different instrument/);
  for (const bad of [
    null,
    "https://other.invalid/" + path,
    absolute + "?token=secret",
    absolute + "#frag",
    "/" + path + "/../../a.png",
    absolute.replace(".png", ".svg"),
    "//eodhd.com/" + path,
    "https://user@eodhd.com/" + path,
    "https://eodhd.com:999/" + path,
  ]) {
    assert.equal(eodLogoUrl(bad), null);
    assert.equal(profile(bad).company.logoUrl, undefined);
  }
});
test("Only bounded raster responses from the trusted profile reach the authenticated web app", async () => {
  let calls = 0;
  const out = await logoImage(absolute, async (url, opts) => {
    calls++;
    assert.equal(url, absolute);
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.redirect, "error");
    return image();
  });
  assert.equal(calls, 1);
  assert.equal(out, dataUrl);
  assert.equal(inlineLogo(out), dataUrl);
  for (const bad of [
    absolute,
    "data:image/svg+xml;base64,PHN2Zz4=",
    "data:image/png;base64,x!",
    dataUrl + "a".repeat(2 * maxLogoBytes),
  ])
    assert.equal(inlineLogo(bad), null);
  assert.equal(
    await logoImage("https://other.invalid/x.png", async () => {
      calls++;
      return image();
    }),
    null,
  );
  assert.equal(calls, 1);
  for (const read of [
    () => image(png, "image/jpeg"),
    () => image(png, "text/html"),
    () => image("<svg>"),
    () => image(Buffer.alloc(maxLogoBytes + 1)),
    () => Response.redirect(absolute),
    () => {
      throw Error("Offline");
    },
  ]) {
    assert.equal(await logoImage(absolute, read), null);
  }
});
test("Repeated logo mounts during the same network read share one lookup and tolerate partial coverage", async () => {
  const exports = {};
  const requests = [];
  let begin, finish;
  const started = new Promise((resolve) => {
    begin = resolve;
  });
  const api = async (path) => {
    requests.push(path);
    begin();
    return new Promise((resolve) => {
      finish = resolve;
    });
  };
  const modules = { "./client": { api }, "./logo-policy": { inlineLogo } };
  new Function(
    "exports",
    "require",
    transpile(readFileSync("lib/logo-client.ts", "utf8")),
  )(exports, (name) => modules[name]);
  const first = exports.requestLogo("EXAMPLE"),
    other = exports.requestLogo("MISSING");
  await started;
  const second = exports.requestLogo("EXAMPLE");
  finish({ EXAMPLE: dataUrl, MISSING: absolute });
  assert.equal(await first, dataUrl);
  assert.equal(await second, dataUrl);
  assert.equal(await other, null);
  assert.equal(await exports.requestLogo("EXAMPLE"), dataUrl);
  assert.deepEqual(requests, ["logos?format=inline&symbols=EXAMPLE%2CMISSING"]);
});
test("One invalid symbol does not suppress other logos or trigger lookups for unsupported listings", async () => {
  const exports = {};
  const lookups = [];
  const modules = {
    "@/lib/server": {
      account: async () => ({ user: { id: "local" } }),
      limit: async () => {},
      privateJson: (data) => Response.json(data),
      failure: (error) => {
        throw error;
      },
    },
    "@/lib/logo-image": {
      logoImage: (url) => logoImage(url, async () => image()),
    },
    "@/lib/provider-symbol": { providerSymbol },
    "@/lib/company-profiles": {
      companyLogo: async (symbol) => {
        lookups.push(symbol);
        return { symbol, logoUrl: symbol === "CBRS" ? absolute : null };
      },
    },
  };
  new Function(
    "exports",
    "require",
    transpile(readFileSync("app/api/logos/route.ts", "utf8")),
  )(exports, (name) => modules[name]);
  const response = await exports.GET(
    new Request(
      "https://auryn.invalid/api/logos?format=inline&symbols=CBRS,CBRS.US,_,BTC/USD,ETF.TO,FPS",
    ),
  );
  assert.deepEqual(lookups, ["CBRS", "FPS"]);
  assert.deepEqual(await response.json(), { CBRS: dataUrl, FPS: null });
});
