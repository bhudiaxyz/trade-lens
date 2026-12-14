// The instrument panel's notes card: the user's own note on the instrument, and prices they've marked, which the
// price chart draws as lines. Both are saved to their account (data/annotations.ts): the note shortly after typing
// stops (and when the box loses focus), a price as it's added or removed.

import { getAnnotation, LEVELS_MAX, NOTE_MAX, saveAnnotation, type Annotation } from "../../data/annotations";
import type { Client } from "../../data/supabase";
import type { InstrumentSummary } from "../../data/watchlists";
import { button, el, errorText, fold, statusLine } from "../../components/dom";

const SAVE_DELAY_MS = 800; // after the last key, before the note saves

// `onLevels` hears the marked prices whenever they change, starting with the saved ones; `money` formats one.
export function notesCard(
    db: Client,
    instrument: InstrumentSummary,
    money: (v: number) => string,
    onLevels: (levels: number[]) => void,
    signal: AbortSignal
): HTMLElement {
    const saved: Annotation = { note: "", levels: [] };
    let timer = 0;
    const status = statusLine();
    const note = el("textarea", {
        id: "instrument-note",
        rows: "3",
        maxlength: String(NOTE_MAX),
        placeholder: "Why you're watching it, what would change your mind…",
        disabled: "",
    });
    const levelInput = el("input", {
        id: "instrument-level",
        type: "number",
        step: "any",
        min: "0",
        inputmode: "decimal",
        placeholder: "Price",
        disabled: "",
    });
    const add = el("button", { type: "submit", disabled: "" }, "Mark price");
    const chips = el("ul", { class: "level-chips", "aria-label": "Marked prices" });
    const form = el(
        "form",
        { class: "level-form" },
        el("label", { for: "instrument-level", class: "visually-hidden" }, "Price to mark on the chart"),
        levelInput,
        add
    );

    async function save(next: Annotation, done: string): Promise<void> {
        try {
            await saveAnnotation(db, instrument.id, next);
            if (signal.aborted) return;
            Object.assign(saved, next);
            status.textContent = done;
        } catch (error) {
            if (!signal.aborted) status.textContent = `Not saved: ${errorText(error)}`;
        }
    }

    function drawChips(): void {
        chips.replaceChildren(
            ...[...saved.levels]
                .sort((a, b) => b - a)
                .map((level) =>
                    el(
                        "li",
                        {},
                        money(level),
                        button(
                            "×",
                            async () => {
                                await save(
                                    { note: saved.note, levels: saved.levels.filter((l) => l !== level) },
                                    `Removed ${money(level)}.`
                                );
                                drawChips();
                                onLevels(saved.levels);
                                levelInput.focus();
                            },
                            "quiet drop",
                            { "aria-label": `Remove the line at ${money(level)}` }
                        )
                    )
                )
        );
        const full = saved.levels.length >= LEVELS_MAX;
        add.disabled = full;
        levelInput.disabled = full;
        levelInput.placeholder = full ? `Up to ${LEVELS_MAX} prices` : "Price";
    }

    const saveNote = () => {
        clearTimeout(timer);
        if (note.value !== saved.note) void save({ note: note.value, levels: saved.levels }, "Note saved.");
    };
    note.addEventListener("input", () => {
        clearTimeout(timer);
        timer = setTimeout(saveNote, SAVE_DELAY_MS);
    });
    note.addEventListener("blur", saveNote);
    signal.addEventListener("abort", () => clearTimeout(timer));

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const level = Number(levelInput.value);
        if (!(level > 0) || saved.levels.includes(level)) return;
        await save({ note: saved.note, levels: [...saved.levels, level] }, `Marked ${money(level)} on the chart.`);
        levelInput.value = "";
        drawChips();
        onLevels(saved.levels);
    });

    getAnnotation(db, instrument.id)
        .then((a) => {
            if (signal.aborted) return;
            Object.assign(saved, a);
            note.value = a.note;
            note.disabled = false;
            add.disabled = false;
            levelInput.disabled = false;
            drawChips();
            onLevels(saved.levels);
        })
        .catch((error) => {
            if (!signal.aborted) status.textContent = `Notes aren't available: ${errorText(error)}`;
        });

    return fold(
        "Your notes",
        false,
        el(
            "div",
            { class: "notes-card" },
            el("label", { for: "instrument-note", class: "visually-hidden" }, `Your note on ${instrument.symbol}`),
            note,
            el("p", { class: "hint" }, "Marked prices are drawn on the chart as lines. Only you can see these."),
            form,
            chips,
            status
        )
    );
}
