import { describe, expect, it } from "vitest";
import { parseTrainingPlanImport, trainingPlanImportPrompt } from "./planImport";

const validJson = JSON.stringify({
  version: 1,
  name: "Ganzkörper",
  days: [{
    title: "Training A",
    focus: "Ganzkörper",
    exercises: [{
      name: "Kniebeugen",
      workingSets: 3,
      repMin: 6,
      repMax: 8,
      category: "heavy"
    }]
  }]
});

describe("parseTrainingPlanImport", () => {
  it("parses raw JSON and a single ChatGPT code block", () => {
    expect(parseTrainingPlanImport(validJson).name).toBe("Ganzkörper");
    expect(parseTrainingPlanImport(`\`\`\`json\n${validJson}\n\`\`\``).days).toHaveLength(1);
  });

  it("allows training days without exercises", () => {
    const input = JSON.stringify({
      version: 1,
      name: "Unvollständiger Plan",
      days: [{ title: "Pull A", focus: "Rücken", exercises: [] }]
    });
    expect(parseTrainingPlanImport(input).days[0].exercises).toEqual([]);
  });

  it("accepts valid weekdays and rejects duplicate assignments", () => {
    const input = JSON.parse(validJson);
    input.days[0].weekday = "monday";
    input.days.push({ weekday: "monday", title: "Training B", focus: "Ganzkörper", exercises: [] });
    expect(() => parseTrainingPlanImport(JSON.stringify(input))).toThrow("Fatness-Format");
    input.days[1].weekday = "wednesday";
    expect(parseTrainingPlanImport(JSON.stringify(input)).days[1].weekday).toBe("wednesday");
  });

  it("rejects prose, broken JSON, and the wrong shape", () => {
    expect(() => parseTrainingPlanImport(`Hier ist dein Plan:\n${validJson}`)).toThrow("nicht gültig");
    expect(() => parseTrainingPlanImport("{ invalid }")).toThrow("nicht gültig");
    expect(() => parseTrainingPlanImport('{"version":1,"name":"Leer","days":[]}')).toThrow("Fatness-Format");
  });

  it("provides a prompt containing the versioned contract", () => {
    expect(trainingPlanImportPrompt).toContain('"version": 1');
    expect(trainingPlanImportPrompt).toContain("Gib ausschließlich ein gültiges JSON-Objekt zurück");
  });
});
