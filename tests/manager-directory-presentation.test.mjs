import RecordTable from "./helpers/record-table.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { ArrowUpRight } from "lucide-react";
import * as jsx from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import * as format from "../lib/format.ts";

test("manager directory shows featured firms and searchable holdings without opening a nested filter", () => {
  const source = ts.transpileModule(
    fs.readFileSync("components/InstitutionFinder.tsx", "utf8"),
    {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
      },
    },
  ).outputText;
  const requested = [];
  const deps = {
    "./RecordTable": RecordTable,
    "lucide-react": { ArrowUpRight },
    "@/lib/format": format,
    "react/jsx-runtime": jsx,
    react: React,
    "./InstitutionDetail": () => null,
    "./InstitutionFinder.module.css": {},
    "./Session": {
      useResource(key) {
        requested.push(key);
        return {
          loading: false,
          data: {
            quarter: "2026Q3",
            offset: 0,
            totalCount: 1,
            returnedCount: 1,
            retrievedAt: "2026-10-30T12:00:00Z",
            institutions: [
              {
                cik: "0000000001",
                displayName: "Test firm",
                totalValueUsd: 5200000,
                holdingsCount: 43,
              },
            ],
          },
        };
      },
    },
  };
  const mod = { exports: {} };
  new Function("require", "module", "exports", source)(
    (key) => {
      assert.ok(key in deps, key);
      return deps[key];
    },
    mod,
    mod.exports,
  );
  const body = renderToStaticMarkup(
    React.createElement(mod.exports.default, { defaultOpen: true }),
  );
  assert.deepEqual(requested, ["institution-directory?q=&offset=0"]);
  assert.match(body, /<details[^>]* open/);
  assert.match(body, /<summary hidden/);
  assert.match(body, /type="search"/);
  assert.match(body, /Pershing Square/);
  assert.equal((body.match(/Berkshire Hathaway/g) || []).length, 1);
  assert.match(body, /View holdings: Test firm/);
  assert.match(body, />43</);
  assert.doesNotMatch(body, /title=|↗/);
  assert.match(body, /<svg[^>]*aria-hidden="true"/);
});
