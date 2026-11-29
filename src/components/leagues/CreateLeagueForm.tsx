import React, { useState } from "react";
import { Handshake, Minus, Plus, Trophy } from "lucide-react";
import { FormField } from "@/components/auth/FormField";
import { ServerError } from "@/components/auth/ServerError";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { PlayerListField } from "@/components/leagues/PlayerListField";
import { usePlayerList } from "@/components/hooks/usePlayerList";
import { createTournamentSchema } from "@/lib/validation/league";
import type { TournamentFormat } from "@/types";

/** Values a new season starts from (a cloned tournament). */
export interface CreateFormInitial {
  format: TournamentFormat;
  name: string;
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  /** Player names in entry (seed) order. */
  players: string[];
  /** Group format only. */
  groupCount?: number;
  groupAdvance?: number;
}

interface Props {
  serverError?: string | null;
  initial?: CreateFormInitial | null;
}

type FieldName = "name" | "pointsWin" | "pointsDraw" | "pointsLoss";

interface FormErrors {
  fields: Partial<Record<FieldName, string>>;
  rows: Partial<Record<number, string>>;
  list?: string;
}

const FORMAT_OPTIONS: { value: TournamentFormat; label: string }[] = [
  { value: "league", label: "League" },
  { value: "cup", label: "Cup" },
  { value: "groups", label: "Groups + knockout" },
];

const GROUP_COUNT_OPTIONS = [
  { value: "2", label: "2 groups" },
  { value: "4", label: "4 groups" },
];

const GROUP_ADVANCE_OPTIONS = [
  { value: "1", label: "Group winners" },
  { value: "2", label: "Top 2 of each group" },
];

const NAME_LABEL: Record<TournamentFormat, string> = {
  league: "League name",
  cup: "Cup name",
  groups: "Tournament name",
};

const SUBMIT_LABEL: Record<TournamentFormat, [string, string]> = {
  league: ["Create league", "Creating league..."],
  cup: ["Create cup", "Creating cup..."],
  groups: ["Create tournament", "Creating tournament..."],
};

interface RadioGroupProps {
  legend: string;
  name: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}

/** A row of native radios (submitted as-is by the form) under a legend. */
function RadioGroup({ legend, name, value, options, onChange }: RadioGroupProps) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-foreground mb-1 block text-sm">{legend}</legend>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {options.map((option) => (
          <label key={option.value} className="text-foreground flex items-center gap-2 text-sm">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => {
                onChange(option.value);
              }}
              className="accent-primary focus-visible:ring-ring size-4 outline-hidden focus-visible:ring-2"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const NO_ERRORS: FormErrors = { fields: {}, rows: {} };
const FIELD_NAMES = new Set<PropertyKey>(["name", "pointsWin", "pointsDraw", "pointsLoss"]);

function isFieldName(key: PropertyKey | undefined): key is FieldName {
  return key !== undefined && FIELD_NAMES.has(key);
}

export default function CreateLeagueForm({ serverError, initial = null }: Props) {
  const [format, setFormat] = useState<TournamentFormat>(initial?.format ?? "league");
  const [name, setName] = useState(initial?.name ?? "");
  // A cup stores 0/0/0 points; a league cloned from it still starts from the usual 3/1/0.
  const clonedPoints = initial && initial.format !== "cup" ? initial : null;
  const [pointsWin, setPointsWin] = useState(String(clonedPoints?.pointsWin ?? 3));
  const [pointsDraw, setPointsDraw] = useState(String(clonedPoints?.pointsDraw ?? 1));
  const [pointsLoss, setPointsLoss] = useState(String(clonedPoints?.pointsLoss ?? 0));
  const players = usePlayerList(initial?.players);
  const [groupCount, setGroupCount] = useState(String(initial?.groupCount ?? 2));
  const [groupAdvance, setGroupAdvance] = useState(String(initial?.groupAdvance ?? 2));
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);

  function validate() {
    // Mirror the endpoint: empty rows are dropped before validation.
    const filledRows = players.rows.filter((row) => row.value.trim() !== "");
    const result = createTournamentSchema.safeParse({
      format,
      name,
      pointsWin,
      pointsDraw,
      pointsLoss,
      groupCount,
      groupAdvance,
      players: filledRows.map((row) => row.value),
    });

    if (result.success) {
      setErrors(NO_ERRORS);
      return true;
    }

    const next: FormErrors = { fields: {}, rows: {} };
    for (const issue of result.error.issues) {
      const [key, index] = issue.path;
      if (isFieldName(key)) {
        next.fields[key] ??= issue.message;
      } else if (key === "players" && typeof index === "number") {
        // Index refers to the filtered list; map it back to the row's stable id.
        const row = filledRows.at(index);
        if (row) next.rows[row.id] ??= issue.message;
      } else if (key === "players") {
        next.list ??= issue.message;
      }
    }
    setErrors(next);
    return false;
  }

  function clearFieldError(field: FieldName) {
    if (errors.fields[field]) setErrors((prev) => ({ ...prev, fields: { ...prev.fields, [field]: undefined } }));
  }

  function clearPointsErrors() {
    setErrors((prev) => ({
      ...prev,
      fields: { ...prev.fields, pointsWin: undefined, pointsDraw: undefined, pointsLoss: undefined },
    }));
  }

  function handleSubmit(e: React.SubmitEvent<HTMLFormElement>) {
    if (!validate()) {
      e.preventDefault();
    }
  }

  return (
    <form method="POST" action="/api/leagues" className="space-y-4" onSubmit={handleSubmit} noValidate>
      <RadioGroup
        legend="Format"
        name="format"
        value={format}
        options={FORMAT_OPTIONS}
        onChange={(value) => {
          const next = FORMAT_OPTIONS.find((option) => option.value === value);
          if (next) setFormat(next.value);
          setErrors(NO_ERRORS);
        }}
      />

      <FormField
        id="name"
        label={NAME_LABEL[format]}
        value={name}
        onChange={(v) => {
          setName(v);
          clearFieldError("name");
        }}
        placeholder="Friday FIFA league"
        error={errors.fields.name}
        icon={<Trophy className="size-4" />}
      />

      {format === "groups" && (
        <div className="border-border bg-secondary/30 space-y-4 rounded-lg border p-4">
          <RadioGroup
            legend="Groups"
            name="groupCount"
            value={groupCount}
            options={GROUP_COUNT_OPTIONS}
            onChange={(value) => {
              setGroupCount(value);
              setErrors((prev) => ({ ...prev, list: undefined }));
            }}
          />
          <RadioGroup
            legend="Through to the knockout"
            name="groupAdvance"
            value={groupAdvance}
            options={GROUP_ADVANCE_OPTIONS}
            onChange={setGroupAdvance}
          />
          <p className="text-muted-foreground text-xs">
            Players are dealt into groups in the order you enter them (1st to group A, 2nd to B, then back), so list
            your strongest first. Every group needs at least 3 players. Level players are split by goal difference,
            goals scored, then name.
          </p>
        </div>
      )}

      {format !== "cup" && (
        <div className="grid grid-cols-3 gap-3">
          <FormField
            id="pointsWin"
            type="number"
            label="Win"
            value={pointsWin}
            onChange={(v) => {
              setPointsWin(v);
              clearPointsErrors();
            }}
            error={errors.fields.pointsWin}
            icon={<Plus className="size-4" />}
          />
          <FormField
            id="pointsDraw"
            type="number"
            label="Draw"
            value={pointsDraw}
            onChange={(v) => {
              setPointsDraw(v);
              clearPointsErrors();
            }}
            error={errors.fields.pointsDraw}
            icon={<Handshake className="size-4" />}
          />
          <FormField
            id="pointsLoss"
            type="number"
            label="Loss"
            value={pointsLoss}
            onChange={(v) => {
              setPointsLoss(v);
              clearPointsErrors();
            }}
            error={errors.fields.pointsLoss}
            icon={<Minus className="size-4" />}
          />
        </div>
      )}

      <PlayerListField
        rows={players.rows}
        canAdd={players.canAdd}
        canRemove={players.canRemove}
        onAdd={players.addRow}
        onRemove={(id) => {
          players.removeRow(id);
          setErrors((prev) => ({ ...prev, rows: { ...prev.rows, [id]: undefined }, list: undefined }));
        }}
        onChange={(id, value) => {
          players.updateRow(id, value);
          setErrors((prev) => ({ ...prev, rows: { ...prev.rows, [id]: undefined }, list: undefined }));
        }}
        rowErrors={errors.rows}
        listError={errors.list}
      />

      <ServerError message={serverError} />

      <SubmitButton pendingText={SUBMIT_LABEL[format][1]} icon={<Trophy className="size-4" />}>
        {SUBMIT_LABEL[format][0]}
      </SubmitButton>
    </form>
  );
}
