import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ConfirmDialog } from "./Dialog";

describe("ConfirmDialog markup", () => {
  it("keeps every close action disabled and exposes errors while pending", () => {
    const markup = renderToStaticMarkup(
      <ConfirmDialog
        description="Der Eintrag wird dauerhaft gelöscht."
        error="Löschen fehlgeschlagen."
        onClose={() => undefined}
        onConfirm={() => undefined}
        open
        pending
        title="Eintrag löschen?"
      />
    );

    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain('role="alert"');
    expect(markup).toContain("Löschen fehlgeschlagen.");
    expect(markup).toContain("Wird verarbeitet …");
    expect(markup.match(/<button[^>]*disabled=""/g)).toHaveLength(3);
  });
});
