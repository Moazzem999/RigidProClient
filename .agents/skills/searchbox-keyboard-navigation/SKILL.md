---
name: searchbox-keyboard-navigation
description: >-
  Add keyboard navigation (ArrowDown, ArrowUp, Enter, Escape) and active item
  highlighting to autocomplete/search dropdowns in RigidProClient.
---

# Searchbox Keyboard Navigation Skill

Use this pattern whenever implementing or updating a search/autocomplete dropdown in `RigidProClient` so users can navigate results with the keyboard.

## Behavior Requirements

1. **ArrowDown**:
   - Prevent default cursor movement.
   - Move highlight down through visible result items, wrapping from the last item back to index `0`.
   - Scroll the highlighted item into view (`el.scrollIntoView({ block: 'nearest' })`).
2. **ArrowUp**:
   - Prevent default cursor movement.
   - Move highlight up through visible result items, wrapping from index `0` (or `-1`) to the last item.
   - Scroll the highlighted item into view.
3. **Enter**:
   - When an item is highlighted (`activeIndex >= 0`), prevent default form submission and trigger the same selection handler used for mouse click.
4. **Escape**:
   - Close the dropdown and reset `activeIndex = -1`.
5. **Reset**:
   - Reset `activeIndex = -1` whenever the search input changes, results re-render, the clear button is clicked, or clicking outside closes the dropdown.

## CSS Pattern

Style `.active` identically to `:hover` on dropdown items:

```css
.search-dropdown-item:hover,
.search-dropdown-item.active {
    background-color: #eff6ff;
}
```

## JavaScript Pattern

```javascript
let activeSearchIndex = -1;

function updateDropdownHighlight($items) {
    $items.removeClass('active');
    if (activeSearchIndex >= 0 && activeSearchIndex < $items.length) {
        const $active = $items.eq(activeSearchIndex).addClass('active');
        const el = $active[0];
        if (el && typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ block: 'nearest' });
        }
    }
}

$searchInput.on('keydown', function (e) {
    if ($dropdown.hasClass('d-none')) return;

    const $items = $dropdown.find('.search-dropdown-item');
    if (!$items.length) return;

    if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeSearchIndex = (activeSearchIndex + 1) % $items.length;
        updateDropdownHighlight($items);
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeSearchIndex = activeSearchIndex <= 0 ? $items.length - 1 : activeSearchIndex - 1;
        updateDropdownHighlight($items);
    } else if (e.key === 'Enter') {
        if (activeSearchIndex >= 0 && activeSearchIndex < $items.length) {
            e.preventDefault();
            selectItem($items.eq(activeSearchIndex));
        }
    } else if (e.key === 'Escape') {
        e.preventDefault();
        $dropdown.addClass('d-none');
        activeSearchIndex = -1;
    }
});
```

Reference implementation: [Views/Employee/Tasks.cshtml](file:///f:/RajibVai/RigidProSystem/RigidProClient/Views/Employee/Tasks.cshtml) and [wwwroot/js/employee-tasks.js](file:///f:/RajibVai/RigidProSystem/RigidProClient/wwwroot/js/employee-tasks.js).
