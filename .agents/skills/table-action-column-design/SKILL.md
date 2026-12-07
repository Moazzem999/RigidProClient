---
name: table-action-column-design
description: >-
  UI conventions for RigidProClient dashboard data tables and row action
  columns (.employee-actions-group and .btn-action-icon).
---

# RigidProClient Table Action Column Design Skill

For all new data tables in `RigidProClient`, always use the standard `.employee-actions-group` and `.btn-action-icon` action column design (matching `Views/Employee/List.cshtml`, `Views/Employee/Tasks.cshtml`, and `Views/Settings/*`).

## Guidelines

- Wrap row action buttons in `<div class="employee-actions-group">`.
- Keep the `Actions` / `Action` column right-aligned (`<th class="text-end">` and `<td class="text-end">`).
- Use `<button type="button" class="btn-action-icon ...">` (`34px x 34px`, `border-radius: 8px`, `1.5px` colored border) with:
  - **View**: `btn-action-view` (`#93c5fd` border, `#2563eb` color, `bi-eye`)
  - **Edit/Update**: `btn-action-edit` (`#fde047` border, `#ca8a04` color, `bi-pencil-square`, toggled by `isModify`)
  - **Delete**: `btn-action-delete` (`#fca5a5` border, `#ef4444` color, `bi-trash`, toggled by `isDelete`)

## HTML Pattern

```html
<td class="text-end">
    <div class="employee-actions-group">
        <button type="button" class="btn-action-icon btn-action-view" title="View">
            <i class="bi bi-eye"></i>
        </button>
        ${permissions.isModify ? `
        <button type="button" class="btn-action-icon btn-action-edit" title="Update">
            <i class="bi bi-pencil-square" style="pointer-events: none;"></i>
        </button>
        ` : ''}
        ${permissions.isDelete ? `
        <button type="button" class="btn-action-icon btn-action-delete" title="Delete">
            <i class="bi bi-trash" style="pointer-events: none;"></i>
        </button>
        ` : ''}
    </div>
</td>
```

## CSS Pattern

```css
.employee-actions-group {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.4rem;
}

.btn-action-icon {
    width: 34px;
    height: 34px;
    border-radius: 8px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.95rem;
    background-color: #ffffff;
    cursor: pointer;
    transition: all 0.15s ease;
    padding: 0;
}

.btn-action-icon.btn-action-view { border: 1.5px solid #93c5fd; color: #2563eb; }
.btn-action-icon.btn-action-view:hover { background-color: #eff6ff; border-color: #60a5fa; color: #1d4ed8; transform: translateY(-1px); }

.btn-action-icon.btn-action-edit { border: 1.5px solid #fde047; color: #ca8a04; }
.btn-action-icon.btn-action-edit:hover { background-color: #fefce8; border-color: #eab308; color: #a16207; transform: translateY(-1px); }

.btn-action-icon.btn-action-delete { border: 1.5px solid #fca5a5; color: #ef4444; }
.btn-action-icon.btn-action-delete:hover { background-color: #fff1f2; border-color: #f87171; color: #dc2626; transform: translateY(-1px); }
```
