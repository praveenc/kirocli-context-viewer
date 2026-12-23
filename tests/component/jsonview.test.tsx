// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { JsonView } from "../../src/web/components/JsonView.js";

afterEach(cleanup);

describe("JsonView", () => {
  it("AC-23 the JSON view highlights keys, strings, numbers, booleans and null", () => {
    const { container } = render(<JsonView value={{ name: "kcv", n: 42, ok: true, no: null }} />);
    expect(container.querySelector(".json-key")?.textContent).toBe('"name"');
    expect(container.querySelector(".json-string")?.textContent).toBe('"kcv"');
    expect(container.querySelector(".json-number")?.textContent).toBe("42");
    expect(container.querySelector(".json-boolean")?.textContent).toBe("true");
    expect(container.querySelector(".json-null")?.textContent).toBe("null");
    expect(container.querySelectorAll(".json-punct").length).toBeGreaterThan(0);
  });

  it("AC-23 nodes collapse and expand", () => {
    const { container, getByLabelText, queryByLabelText } = render(<JsonView value={{ a: { b: 1, c: 2 } }} />);
    expect(container.textContent).toContain('"b"');
    const btn = getByLabelText("Collapse $.a");
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(btn);
    expect(container.textContent).not.toContain('"b"');
    expect(container.textContent).toContain("2 keys");
    expect(queryByLabelText("Collapse $.a")).toBeNull();
    const ex = getByLabelText("Expand $.a");
    expect(ex.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(ex);
    expect(container.textContent).toContain('"b"');
  });

  it("AC-23 nodes past the initial depth start collapsed and large arrays page by 100", () => {
    const deep = { l1: { l2: { l3: { x: 1 } } } };
    const a = render(<JsonView value={deep} />);
    expect(a.container.textContent).toContain('"l3"');
    expect(a.container.textContent).not.toContain('"x"');
    expect(a.getByLabelText("Expand $.l1.l2.l3").getAttribute("aria-expanded")).toBe("false");
    a.unmount();

    const big = Array.from({ length: 250 }, (_, i) => i);
    const b = render(<JsonView value={big} />);
    expect(b.container.querySelectorAll(".json-number").length).toBe(100);
    fireEvent.click(b.getByText("Show 150 more"));
    expect(b.container.querySelectorAll(".json-number").length).toBe(200);
    fireEvent.click(b.getByText("Show 50 more"));
    expect(b.container.querySelectorAll(".json-number").length).toBe(250);
    expect(b.queryByText(/Show \d+ more/)).toBeNull();
    b.unmount();

    const c = render(<JsonView value={{ list: big }} initiallyExpandedDepth={0} />);
    expect(c.container.textContent).toContain("250 items");
    expect(c.container.querySelectorAll(".json-number").length).toBe(0);
  });

  it("AC-23 long values are set to wrap at 120 characters", () => {
    const { container } = render(<JsonView value={{ long: "x".repeat(500) }} />);
    const lines = container.querySelectorAll<HTMLElement>(".json-line");
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) {
      expect(l.style.maxWidth).toBe("120ch");
      expect(l.style.whiteSpace).toBe("pre-wrap");
    }
  });

  it("AC-23 content is inserted as text, never as HTML", () => {
    const evil = "<img src=x onerror=alert(1)>";
    const { container } = render(<JsonView value={{ k: evil, [evil]: 1 }} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain(evil);
  });
});
