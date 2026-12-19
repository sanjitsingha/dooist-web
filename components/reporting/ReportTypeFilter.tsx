"use client";

import { ActionBadge, REPORT_TYPES } from "@/components/reporting/ActionBadge";
import { FilterCheckbox, FilterDropdown } from "@/components/reporting/FilterDropdown";
import type { ReportType } from "@/lib/activity";

/** Which actions to report on: a dropdown of checkboxes. Nothing ticked means all of them. */
export function ReportTypeFilter({
  selected,
  onChange,
}: {
  selected: readonly ReportType[];
  onChange: (selected: readonly ReportType[]) => void;
}) {
  const summary =
    selected.length === 0 || selected.length === REPORT_TYPES.length
      ? "All Actions"
      : selected.length === 1
        ? REPORT_TYPES.find((type) => type.value === selected[0])?.label
        : `${selected.length} selected`;

  const toggle = (type: ReportType) =>
    onChange(
      selected.includes(type) ? selected.filter((value) => value !== type) : [...selected, type],
    );

  return (
    <FilterDropdown label="Actions to report on" summary={summary} widthClass="w-48">
      {() =>
        REPORT_TYPES.map(({ value, label }) => (
          <FilterCheckbox
            key={value}
            checked={selected.includes(value)}
            onChange={() => toggle(value)}
          >
            <ActionBadge type={value} className="ml-0.5" />
            {label}
          </FilterCheckbox>
        ))
      }
    </FilterDropdown>
  );
}
