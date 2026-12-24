import {
  PDFDocument,
  StandardFonts,
  rgb,
  PDFString,
  type PDFPage,
} from "pdf-lib";
import type { Book } from "./report30";
const ink = rgb(0.065, 0.11, 0.21),
  teal = rgb(0.015, 0.42, 0.42),
  muted = rgb(0.29, 0.35, 0.43),
  rule = rgb(0.84, 0.88, 0.92),
  violet = rgb(0.31, 0.26, 0.72),
  paper = rgb(0.95, 0.98, 0.98);
export async function renderBook(book: Book) {
  const doc = await PDFDocument.create(),
    regular = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle("AURYN / " + book.name);
  const supported = new Set(regular.getCharacterSet());
  const clean = (str: string) =>
    Array.from(
      String(str ?? "")
        .replace(/\s+/g, " ")
        .replaceAll("→", " to ")
        .replaceAll("−", "-")
        .replaceAll("≤", "<=")
        .replaceAll("≥", ">=")
        .replaceAll("≈", "~"),
    )
      .map((c) => (supported.has(c.codePointAt(0)!) ? c : "?"))
      .join("");
  let p: PDFPage,
    y = 0;
  function text(
    str: string,
    x: number,
    t: number,
    size = 11,
    color = ink,
    strong = false,
  ) {
    p.drawText(clean(str), {
      x,
      y: 792 - t,
      size,
      color,
      font: strong ? bold : regular,
    });
  }
  function line(
    x: number,
    t: number,
    x2: number,
    t2: number,
    color = rule,
    thickness = 0.7,
  ) {
    p.drawLine({
      start: { x, y: 792 - t },
      end: { x: x2, y: 792 - t2 },
      color,
      thickness,
    });
  }
  function wrap(str: string, w: number, size: number, strong = false) {
    const font = strong ? bold : regular,
      out: string[] = [];
    let cur = "";
    for (const word of clean(str).split(" ")) {
      const next = cur ? cur + " " + word : word;
      if (font.widthOfTextAtSize(next, size) <= w) {
        cur = next;
        continue;
      }
      if (cur) out.push(cur);
      cur = "";
      for (const c of word) {
        if (font.widthOfTextAtSize(cur + c, size) > w) {
          out.push(cur);
          cur = "";
        }
        cur += c;
      }
    }
    return [...out, cur];
  }
  for (const sheet of book.sheets) {
    function page(cont = false) {
      p = doc.addPage([612, 792]);
      for (const [x, t, color] of [
        [50, 39, violet],
        [61, 31, rgb(0.04, 0.72, 0.64)],
        [61, 47, rgb(1, 0.62, 0.12)],
      ] as const) {
        p.drawSvgPath("M0 -8 L8 0 L0 8 L-8 0 Z", { x, y: 792 - t, color });
        p.drawSvgPath("M0 -8 L8 0 L-8 0 Z", {
          x,
          y: 792 - t,
          color: rgb(1, 1, 1),
          opacity: 0.28,
        });
      }
      text("A U R Y N", 78, 44, 15, ink, true);
      text(book.name.slice(0, 40), 200, 44, 10, muted);
      text(book.date.slice(0, 10), 501, 44, 10, muted);
      line(44, 60, 568, 60);
      y = 104;
      for (const l of wrap(
        sheet.title + (cont ? " / continued" : ""),
        522,
        25,
        true,
      )) {
        text(l, 44, y, 25, ink, true);
        y += 30;
      }
      for (const l of wrap(sheet.sub, 520, 11)) {
        text(l, 44, y, 11, muted);
        y += 16;
      }
      y += 14;
    }
    page();
    if (sheet.story) {
      const lines = wrap(sheet.story.body, 480, 12);
      const heads = wrap(sheet.story.headline, 480, 19, true);
      const height = 88 + lines.length * 17 + (heads.length - 1) * 22;
      p!.drawRectangle({
        x: 44,
        y: 792 - y - height,
        width: 524,
        height,
        color: ink,
      });
      p!.drawRectangle({
        x: 44,
        y: 792 - y - height,
        width: 4,
        height,
        color: rgb(0.18, 0.84, 0.74),
      });
      text(
        "AURYN   /   KEY FINDINGS",
        64,
        y + 24,
        9,
        rgb(0.46, 0.95, 0.85),
        true,
      );
      heads.forEach((h, i) =>
        text(h, 64, y + 56 + i * 22, 19, rgb(1, 1, 1), true),
      );
      lines.forEach((l, i) =>
        text(
          l,
          64,
          y + 81 + (heads.length - 1) * 22 + i * 17,
          12,
          rgb(0.88, 0.91, 1),
        ),
      );
      y += height + 14;
    }
    const c = sheet.chart;
    if (c && c.points.length > 1) {
      if (y + 215 > 720) page(true);
      const values = c.points.map((a) => a.y),
        hi = Math.max(...values, ...(c.bars ? [0] : [])),
        lo = Math.min(...values, ...(c.bars ? [0] : []));
      const Y = (v: number) =>
        y + 171 - (hi === lo ? 65 : (130 * (v - lo)) / (hi - lo));
      p!.drawRectangle({
        x: 44,
        y: 792 - y - 206,
        width: 524,
        height: 206,
        color: paper,
      });
      text(c.label, 56, y + 20, 10, teal, true);
      for (let i = 0; i <= (hi === lo ? 0 : 3); i++) {
        const v = hi - ((hi - lo) * i) / 3;
        line(137, Y(v), 552, Y(v));
        text(
          v.toLocaleString("en-US", {
            notation: "compact",
            maximumFractionDigits: 2,
          }),
          55,
          Y(v) + 3,
          9,
          muted,
        );
      }
      if (c.bars) line(137, Y(0), 552, Y(0), muted);
      const dx = 415 / (values.length - (c.bars ? 0 : 1));
      values.forEach((v, i) => {
        const x = 137 + dx * i;
        if (c.bars) {
          p.drawRectangle({
            x: x + 0.18 * dx,
            y: 792 - Math.max(Y(0), Y(v)),
            width: dx * 0.64,
            height: Math.abs(Y(v) - Y(0)),
            color: v < 0 ? violet : teal,
          });
          const tick = c.points[i].x.slice(0, c.points.length <= 5 ? 9 : 4);
          text(
            tick,
            x + (dx - regular.widthOfTextAtSize(clean(tick), 9)) / 2,
            y + 190,
            9,
            muted,
          );
          if (c.points.length <= 5) {
            const amount = v.toLocaleString("en-US", {
              notation: "compact",
              maximumFractionDigits: 2,
            });
            text(
              amount,
              x + (dx - bold.widthOfTextAtSize(amount, 10)) / 2,
              Y(v) + (v < 0 ? 12 : -5),
              10,
              ink,
              true,
            );
          }
        } else if (i) line(x - dx, Y(values[i - 1]), x, Y(v), teal, 1.65);
      });
      if (!c.bars) {
        text(c.points[0].x.slice(0, 10), 137, y + 190, 9, muted);
        text(
          c.points[values.length - 1].x.slice(0, 10),
          496,
          y + 190,
          9,
          muted,
        );
      }
      y += 230;
    }
    for (const r of sheet.rows) {
      if (
        !r.url &&
        r.value.length > 65 &&
        r.label.length <= 27 &&
        !sheet.chart &&
        r.value.length < 900
      ) {
        const lines = wrap(r.value, 500, 12);
        if (y + lines.length * 17 + 20 > 720) page(true);
        line(44, y - 10, 44, y + 3, teal, 3);
        text(r.label, 54, y, 13, ink, true);
        y += 21;
        for (const part of lines) {
          text(part, 54, y, 12, ink);
          y += 17;
        }
        y += 20;
        continue;
      }
      let url = "";
      try {
        const u = r.url ? new URL(r.url) : null;
        if (u && u.protocol === "https:" && !u.username && !u.password)
          url = u.href;
      } catch {}
      const left = wrap(r.label, 125, 11, true),
        right = wrap(r.value, url ? 309 : 372, 11);
      const block = 16 * Math.max(left.length, right.length);
      if (block < 520 && y + block > 733) page(true);
      for (let j = 0; j < Math.max(left.length, right.length); j++) {
        if (y > 718) {
          page(true);
          if (j > 0 && !left[j]) text("Continued", 44, y, 10, teal, true);
        }
        if (left[j]) text(left[j], 44, y, 11, teal, true);
        if (right[j]) text(right[j], 182, y, 11, ink);
        if (url && j === 0) {
          text("Source", 521, y, 10, violet, true);
          const ref = doc.context.register(
            doc.context.obj({
              Type: "Annot",
              Subtype: "Link",
              Rect: [513, 786 - y, 566, 805 - y],
              Border: [0, 0, 0],
              A: {
                S: "URI",
                Type: "Action",
                URI: PDFString.of(
                  url.replace(/[()\\]/g, (v) =>
                    encodeURIComponent(v)
                      .replace("(", "%28")
                      .replace(")", "%29"),
                  ),
                ),
              },
            }),
          );
          p!.node.addAnnot(ref);
        }
        y += 16;
      }
      line(44, y, 568, y);
      y += 23;
    }
  }
  const pages = doc.getPages();
  pages.forEach((page, i) => {
    p = page;
    line(44, 746, 568, 746);
    text(
      "AURYN INVEST     /     Research only. Verify with original disclosures.",
      44,
      766,
      9,
      muted,
    );
    text(i + 1 + "   /   " + pages.length, 509, 766, 9, teal, true);
  });
  return doc.save();
}
