---
description: "Use when writing Angular components with reactive forms, signals, or change detection. Covers zoneless Angular pitfalls with RxJS valueChanges subscriptions and signal updates."
applyTo: "src/**/*.ts"
---
# Zoneless Angular — Signal & Form Reactivity Rules

This project uses `provideZonelessChangeDetection()`. Zone.js is **not** loaded. Angular only re-renders when it detects signal reads in templates or when events are handled through Angular's event system.

## Critical Rule: Never update signals inside RxJS subscriptions

RxJS `valueChanges` callbacks run outside Angular's awareness. Signal updates inside them **will not trigger re-render**.

```typescript
// ❌ BROKEN in zoneless — view won't update
this.form.controls.leaveTypeId.valueChanges.subscribe(() => {
  this.selectedBalance.set(newValue); // signal set, but Angular doesn't know
});

// ✅ CORRECT — use template event bindings
// In template: (selectionChange)="onLeaveTypeChange()"
onLeaveTypeChange(): void {
  this.selectedBalance.set(newValue); // Angular handles the event, triggers CD
}
```

## Apply this pattern to all form controls

| Control | Wrong (RxJS) | Right (Template Event) |
|---------|-------------|----------------------|
| `mat-select` | `valueChanges.subscribe()` | `(selectionChange)="handler()"` |
| `matDatepicker` | `valueChanges.subscribe()` | `(dateChange)="handler()"` |
| `input` | `valueChanges.subscribe()` | `(input)="handler()"` or `(change)="handler()"` |
| `mat-checkbox` | `valueChanges.subscribe()` | `(change)="handler()"` |

## When RxJS subscriptions are unavoidable

If you must use `valueChanges` (e.g. debounce, combineLatest), inject `ChangeDetectorRef` and call `markForCheck()`:

```typescript
private readonly cdr = inject(ChangeDetectorRef);

this.form.controls.search.valueChanges.pipe(
  debounceTime(300),
).subscribe(value => {
  this.results.set(this.search(value));
  this.cdr.markForCheck();
});
```
