// @vitest-environment jsdom
// The markdown view of steering files and skills: React elements only, never HTML from the file.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Markdown } from "../../src/web/components/Markdown.js";

afterEach(cleanup);

describe("markdown", () => {
  it("AC-22 it renders headings, lists, code, tables, quotes and front matter", () => {
    const { container } = render(<Markdown source={"---\na: 1\n---\n# Title\n\nSome **bold** and `code` and _it_.\n\n- one\n  - nested\n- two\n\n1. first\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n> quote\n\n```ts\nconst x = 1;\n```\n"} />);
    expect(container.querySelector(".md-front")!.textContent).toBe("a: 1");
    expect(container.querySelector("h4")!.textContent).toBe("Title");
    expect([...container.querySelectorAll("strong, p code, em")].map((e) => e.textContent)).toEqual(["bold", "code", "it"]);
    expect(container.querySelectorAll("ul ul li")).toHaveLength(1);
    expect(container.querySelector("ol li")!.textContent).toBe("first");
    expect([...container.querySelectorAll("td")].map((e) => e.textContent)).toEqual(["1", "2"]);
    expect(container.querySelector("blockquote")!.textContent).toBe("quote");
    expect(container.querySelector("pre:not(.md-front)")!.textContent).toBe("const x = 1;");
  });

  it("AC-22 HTML and links in a file stay text", () => {
    const { container } = render(<Markdown source={'<img src=x onerror="alert(1)"> [site](https://example.test/a) **[redacted: jwt, 20 chars]**'} />);
    expect(container.querySelector("img, a, script")).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror="alert(1)">');
    expect(container.querySelector(".md-link")!.getAttribute("title")).toBe("https://example.test/a");
    expect(container.querySelector(".redacted-mark")).not.toBeNull();
  });

  it("AC-22 odd input ends: an open fence, a lone marker, a long run of blank lines", () => {
    for (const s of ["```\nopen", "-", "#", "|", "---", `${"\n".repeat(5000)}x`, "* * *", "a\n- b\nc"]) expect(() => render(<Markdown source={s} />)).not.toThrow();
  });
});
