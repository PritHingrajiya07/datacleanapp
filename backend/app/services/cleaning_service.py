"""Bridge between API requests and data_cleaner.cleaner operations (1-17)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import pandas as pd

from data_cleaner.cleaner import (
    OperationResult,
    auto_fix_columns,
    change_text_case,
    clean_column_headers,
    clean_special_characters,
    drop_columns,
    filter_rows_by_condition,
    find_and_replace,
    format_currency,
    handle_missing_values,
    merge_columns,
    quick_clean_all,
    remove_duplicates,
    remove_empty_rows_and_columns,
    rename_column,
    round_numbers,
    split_column,
    standardize_dates,
    trim_whitespace,
)


@dataclass(frozen=True)
class ExecutedOperation:
    operation: str
    label: str
    result: OperationResult
    requires_confirmation: bool = False
    confirmation_message: str | None = None


def _validate_selected_columns(
    df: pd.DataFrame,
    columns: list[str],
    *,
    min_cols: int = 1,
    max_cols: int | None = None,
) -> list[str]:
    """Validate selected columns exist in df and satisfy min/max constraints."""
    selected: list[str] = []
    for c in columns:
        if c not in df.columns:
            raise ValueError(f"Column '{c}' does not exist in the current dataset.")
        if c not in selected:
            selected.append(c)

    if len(selected) < min_cols:
        raise ValueError(f"Please select at least {min_cols} column(s).")
    if max_cols is not None and len(selected) > max_cols:
        raise ValueError(f"Please select at most {max_cols} column(s).")
    return selected


def execute_operation(
    df: pd.DataFrame,
    operation: str,
    columns: list[str],
    params: dict[str, Any],
) -> ExecutedOperation:
    """Execute one of the 17 supported cleaning operations on a DataFrame copy."""
    if operation == "trim_whitespace":
        cols = _validate_selected_columns(df, columns, min_cols=1)
        return ExecutedOperation(operation, "Trim Whitespace", trim_whitespace(df, cols))

    if operation == "merge_columns":
        cols = _validate_selected_columns(df, columns, min_cols=2)
        sep = str(params.get("separator", " "))
        new_col = str(params.get("new_column", "")).strip()
        drop_source = bool(params.get("drop_source", False))
        res = merge_columns(df, cols, sep, new_col, drop_source=drop_source)
        confirm = drop_source
        msg = (
            f"This will permanently remove {len([c for c in cols if c != new_col])} source column(s) after merging."
            if confirm
            else None
        )
        return ExecutedOperation(operation, "Merge Columns", res, confirm, msg)

    if operation == "split_column":
        cols = _validate_selected_columns(df, columns, min_cols=1, max_cols=1)
        delimiter = str(params.get("delimiter", ""))
        left_col = str(params.get("left_column", "")).strip()
        right_col = str(params.get("right_column", "")).strip()
        drop_source = bool(params.get("drop_source", False))
        res = split_column(df, cols[0], delimiter, left_col, right_col, drop_source=drop_source)
        confirm = drop_source and cols[0] not in (left_col, right_col)
        msg = f"This will remove the original column '{cols[0]}' after splitting." if confirm else None
        return ExecutedOperation(operation, "Split Column", res, confirm, msg)

    if operation == "standardize_dates":
        cols = _validate_selected_columns(df, columns, min_cols=1)
        date_format = str(params.get("date_format", "YYYY-MM-DD"))
        return ExecutedOperation(
            operation, "Standardize Dates", standardize_dates(df, cols, date_format)
        )

    if operation == "format_currency":
        cols = _validate_selected_columns(df, columns, min_cols=1)
        currency = str(params.get("currency", "$"))
        decimals = int(params.get("decimals", 2))
        thousands_sep = bool(params.get("thousands_sep", True))
        return ExecutedOperation(
            operation,
            "Format Currency",
            format_currency(df, cols, currency, decimals=decimals, thousands_sep=thousands_sep),
        )

    if operation == "auto_fix":
        cols = _validate_selected_columns(df, columns, min_cols=1)
        return ExecutedOperation(operation, "Auto-Fix Data Types", auto_fix_columns(df, cols))

    if operation == "change_case":
        cols = _validate_selected_columns(df, columns, min_cols=1)
        case_mode = str(params.get("case_mode", "title"))
        return ExecutedOperation(operation, "Change Case", change_text_case(df, cols, case_mode))

    if operation == "round_decimals":
        cols = _validate_selected_columns(df, columns, min_cols=1)
        mode = str(params.get("mode", "numeric"))
        decimals = int(params.get("decimals", 2))
        if mode == "integer":
            res = round_numbers(df, cols, decimals=0, as_integer=True)
        elif mode == "fixed_text":
            res = round_numbers(df, cols, decimals=decimals, fixed_text=True)
        elif mode == "numeric":
            res = round_numbers(df, cols, decimals=decimals, fixed_text=False)
        else:
            raise ValueError("Invalid rounding mode. Choose 'numeric', 'fixed_text', or 'integer'.")
        return ExecutedOperation(operation, "Round Decimals", res)

    if operation == "missing_values":
        cols = _validate_selected_columns(df, columns, min_cols=1)
        strategy = str(params.get("strategy", "blank"))
        custom_value = params.get("custom_value")
        res = handle_missing_values(
            df,
            cols,
            strategy,
            custom_value=None if custom_value is None else str(custom_value),
        )
        dropped = int(df.shape[0] - res.dataframe.shape[0])
        confirm = strategy == "drop_rows" and dropped > 0
        msg = f"This will permanently delete {dropped} row(s) containing missing values." if confirm else None
        return ExecutedOperation(operation, "Handle Missing Values", res, confirm, msg)

    if operation == "remove_duplicates":
        subset = None
        if columns:
            subset = _validate_selected_columns(df, columns, min_cols=1)
            if set(subset) == set(df.columns) and len(subset) == len(df.columns):
                subset = None
        keep = str(params.get("keep", "first"))
        if keep not in ("first", "last"):
            raise ValueError("keep must be 'first' or 'last'.")
        res = remove_duplicates(df, subset, keep=keep)  # type: ignore[arg-type]
        dropped = int(df.shape[0] - res.dataframe.shape[0])
        confirm = dropped > 0
        msg = f"This will delete {dropped} duplicate row(s)." if confirm else None
        return ExecutedOperation(operation, "Remove Duplicates", res, confirm, msg)

    if operation == "find_replace":
        cols = _validate_selected_columns(df, columns, min_cols=1)
        find_text = str(params.get("find_text", ""))
        replace_text = str(params.get("replace_text", ""))
        exact_match = bool(params.get("exact_match", False))
        case_sensitive = bool(params.get("case_sensitive", True))
        res = find_and_replace(
            df,
            cols,
            find_text,
            replace_text,
            exact_match=exact_match,
            case_sensitive=case_sensitive,
        )
        return ExecutedOperation(operation, "Find & Replace", res)

    if operation == "manage_columns":
        action = str(params.get("action", "rename"))
        if action == "rename":
            cols = _validate_selected_columns(df, columns, min_cols=1, max_cols=1)
            new_name = str(params.get("new_name", ""))
            res = rename_column(df, cols[0], new_name)
            return ExecutedOperation(operation, "Rename Column", res)
        if action == "drop":
            cols = _validate_selected_columns(df, columns, min_cols=1)
            res = drop_columns(df, cols)
            return ExecutedOperation(
                operation,
                "Drop Columns",
                res,
                True,
                f"This will permanently delete {len(cols)} column(s): {', '.join(cols)}.",
            )
        raise ValueError("Column management action must be 'rename' or 'drop'.")

    if operation == "clean_headers":
        style = str(params.get("style", "snake"))
        return ExecutedOperation(operation, "Clean Headers", clean_column_headers(df, style))

    if operation == "remove_empty":
        drop_rows = bool(params.get("drop_rows", True))
        drop_cols = bool(params.get("drop_cols", True))
        res = remove_empty_rows_and_columns(df, drop_rows=drop_rows, drop_cols=drop_cols)
        rows_del = int(df.shape[0] - res.dataframe.shape[0])
        cols_del = int(df.shape[1] - res.dataframe.shape[1])
        confirm = (rows_del + cols_del) > 0
        msg = f"This will remove {rows_del} empty row(s) and {cols_del} empty column(s)." if confirm else None
        return ExecutedOperation(operation, "Remove Empty Rows & Columns", res, confirm, msg)

    if operation == "special_characters":
        cols = _validate_selected_columns(df, columns, min_cols=1)
        mode = str(params.get("mode", "non_printable"))
        custom_chars = str(params.get("custom_chars", ""))
        res = clean_special_characters(df, cols, mode, custom_chars=custom_chars)
        return ExecutedOperation(operation, "Clean Special Characters", res)

    if operation == "filter_rows":
        cols = _validate_selected_columns(df, columns, min_cols=1, max_cols=1)
        operator = str(params.get("operator", "equals"))
        value = str(params.get("value", ""))
        if not value.strip():
            raise ValueError("Comparison value cannot be empty.")
        action = str(params.get("action", "remove"))
        case_sensitive = bool(params.get("case_sensitive", False))
        res = filter_rows_by_condition(
            df,
            cols[0],
            operator,
            value,
            action=action,
            case_sensitive=case_sensitive,
        )
        removed = int(df.shape[0] - res.dataframe.shape[0])
        confirm = removed > 0
        msg = f"This will delete {removed} row(s) matching the filter." if confirm else None
        return ExecutedOperation(operation, "Filter Rows", res, confirm, msg)

    if operation == "quick_clean_all":
        auto_fix = bool(params.get("auto_fix", False))
        res = quick_clean_all(df, auto_fix=auto_fix)
        rows_del = int(df.shape[0] - res.dataframe.shape[0])
        cols_del = int(df.shape[1] - res.dataframe.shape[1])
        confirm = (rows_del + cols_del) > 0
        msg = (
            f"Quick Clean All will remove {rows_del} empty/duplicate row(s) and {cols_del} empty column(s)."
            if confirm
            else None
        )
        return ExecutedOperation(operation, "Quick Clean All", res, confirm, msg)

    raise ValueError(f"Unsupported operation '{operation}'.")
