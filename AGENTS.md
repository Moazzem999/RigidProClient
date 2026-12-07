---
description: UI conventions for RigidProClient dashboard tables and action columns.
---

# RigidProClient Table UI Guidelines

## Action Column Design
For all new data tables in `RigidProClient`, always use the standard `.employee-actions-group` and `.btn-action-icon` action column design (matching `Views/Employee/List.cshtml`, `Views/Employee/Tasks.cshtml`, and `Views/Settings/*`):

- Wrap row action buttons in `<div class="employee-actions-group">`.
- Use `<button type="button" class="btn-action-icon ...">` (`34px x 34px`, `border-radius: 8px`, `1.5px` colored border) with:
  - View: `btn-action-view` (`#93c5fd` border, `#2563eb` color, `bi-eye`)
  - Edit/Update: `btn-action-edit` (`#fde047` border, `#ca8a04` color, `bi-pencil-square`, toggled by `isModify`)
  - Delete: `btn-action-delete` (`#fca5a5` border, `#ef4444` color, `bi-trash`, toggled by `isDelete`)
- Keep `Actions` / `Action` column right-aligned (`class="text-end"`).
