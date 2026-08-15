import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { emptyCardioDraft } from "./cardio";
import { CardioLogForm } from "./CardioLogForm";

describe("CardioLogForm markup", () => {
  it("marks field requirements, disables controls and exposes server errors while pending", () => {
    const markup = renderToStaticMarkup(
      <CardioLogForm
        error="Speichern fehlgeschlagen."
        initialDraft={emptyCardioDraft(new Date("2026-08-10T12:00:00.000Z"))}
        onCancel={() => undefined}
        onSubmit={() => undefined}
        pending
        submitLabel="Cardio speichern"
      />
    );

    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain('role="alert"');
    expect(markup).toContain("Speichern fehlgeschlagen.");
    expect(markup).toContain("Pflichtfeld");
    expect(markup).toContain("Optional");
    expect(markup.match(/<(?:input|select|textarea|button)[^>]*disabled=""/g)).toHaveLength(10);
  });
});
