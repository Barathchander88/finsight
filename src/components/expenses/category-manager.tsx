"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Archive, ArchiveRestore, Pencil, Plus, Settings2 } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { saveCategoryAction, setCategoryArchivedAction } from "@/actions/transactions";
import { FieldShell, FormError, SelectField, SubmitButton, TextField } from "@/components/forms/form-kit";
import { useActionForm } from "@/components/forms/use-action-form";
import { useServerAction } from "@/components/shared/use-server-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { type CategoryFormInput, categoryFormSchema } from "@/lib/validation/ledger";
import { cn } from "@/lib/utils";
import type { ManagedCategory } from "@/lib/views/expenses";

/** Swatches offered for categories: the banknote palette (docs/DESIGN_DIRECTION.md, light values) in its fixed order, then stone. */
const SWATCHES = ["#1F8FC6", "#A3522A", "#6A58B8", "#A87C00", "#B8236F", "#5E8A1A", "#7E8279"] as const;

type Editing =
  | { mode: "add"; type: "expense" | "income"; parentId?: string }
  | { mode: "edit"; category: ManagedCategory; parentId: string | null }
  | null;

/**
 * Add, rename, recolour, move and archive categories. Two levels: a top-level
 * category and its sub-categories. Archiving hides a category from pickers
 * but keeps every past entry and report intact.
 */
export function CategoryManager({ expense, income }: { expense: ManagedCategory[]; income: ManagedCategory[] }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Settings2 aria-hidden />
        Manage categories
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">
              {editing ? (editing.mode === "add" ? "Add a category" : `Edit ${editing.category.name}`) : "Categories"}
            </DialogTitle>
            <DialogDescription>
              {editing
                ? "Sub-categories roll up into their parent in charts and budgets."
                : "Archived categories disappear from pickers. Their history stays in reports."}
            </DialogDescription>
          </DialogHeader>
          {editing ? (
            <CategoryForm
              editing={editing}
              parents={(editing.mode === "add" ? editing.type : editing.category.type) === "expense" ? expense : income}
              onDone={() => setEditing(null)}
            />
          ) : (
            <Tabs defaultValue="expense">
              <TabsList>
                <TabsTrigger value="expense">Spending</TabsTrigger>
                <TabsTrigger value="income">Income</TabsTrigger>
              </TabsList>
              {(["expense", "income"] as const).map((type) => (
                <TabsContent key={type} value={type} className="pt-3">
                  <Button size="sm" variant="outline" onClick={() => setEditing({ mode: "add", type })} className="mb-3">
                    <Plus aria-hidden />
                    Add {type === "expense" ? "spending" : "income"} category
                  </Button>
                  <ul className="divide-y divide-rule rounded-lg border">
                    {(type === "expense" ? expense : income).map((c) => (
                      <li key={c.id} className="py-1">
                        <CategoryLine category={c} onEdit={() => setEditing({ mode: "edit", category: c, parentId: null })} />
                        {c.children.length > 0 && (
                          <ul className="ml-8 border-l border-rule">
                            {c.children.map((child) => (
                              <li key={child.id}>
                                <CategoryLine
                                  category={child}
                                  onEdit={() => setEditing({ mode: "edit", category: child, parentId: c.id })}
                                />
                              </li>
                            ))}
                          </ul>
                        )}
                        {!c.isArchived && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="ml-8 h-7 text-xs text-muted-foreground"
                            onClick={() => setEditing({ mode: "add", type, parentId: c.id })}
                          >
                            <Plus aria-hidden />
                            Sub-category
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </TabsContent>
              ))}
            </Tabs>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function CategoryLine({ category: c, onEdit }: { category: ManagedCategory; onEdit: () => void }) {
  const archive = useServerAction(setCategoryArchivedAction);
  return (
    <div className={cn("flex items-center gap-2 px-3 py-1.5", c.isArchived && "opacity-60")}>
      <span aria-hidden className="size-3 shrink-0 rounded-full border" style={{ backgroundColor: c.colour ?? "var(--muted)" }} />
      <span className="min-w-0 flex-1 truncate text-sm">
        {c.name}
        {c.isArchived && <span className="ml-2 text-xs text-muted-foreground">archived</span>}
      </span>
      <span className="tabular text-xs text-muted-foreground">
        {c.entries} {c.entries === 1 ? "entry" : "entries"}
      </span>
      <Button size="icon-sm" variant="ghost" onClick={onEdit} aria-label={`Edit ${c.name}`}>
        <Pencil aria-hidden />
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        disabled={archive.pending}
        onClick={() => void archive.run(c.id, !c.isArchived)}
        aria-label={c.isArchived ? `Restore ${c.name}` : `Archive ${c.name}`}
      >
        {c.isArchived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
      </Button>
    </div>
  );
}

function CategoryForm({ editing, parents, onDone }: { editing: NonNullable<Editing>; parents: ManagedCategory[]; onDone: () => void }) {
  const isEdit = editing.mode === "edit";
  const type = isEdit ? editing.category.type : editing.type;
  const hasChildren = isEdit && editing.category.children.length > 0;
  const form = useForm<CategoryFormInput>({
    resolver: zodResolver(categoryFormSchema, undefined, { raw: true }),
    defaultValues: {
      name: isEdit ? editing.category.name : "",
      type,
      parentId: (isEdit ? editing.parentId : editing.parentId) ?? "none",
      colour: isEdit ? (editing.category.colour ?? SWATCHES[0]) : SWATCHES[0],
    },
  });
  const { submit, pending, formError } = useActionForm(
    form,
    (values) => saveCategoryAction(values, isEdit ? editing.category.id : undefined),
    { onSuccess: onDone },
  );
  const errors = form.formState.errors;
  const parentOptions = parents.filter((p) => !p.isArchived && (!isEdit || p.id !== editing.category.id));

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <TextField
        label="Name"
        placeholder={type === "expense" ? "e.g. Pet care" : "e.g. Tutoring"}
        error={errors.name?.message}
        {...form.register("name")}
      />
      <Controller
        control={form.control}
        name="parentId"
        render={({ field }) => (
          <SelectField
            label="Belongs under"
            value={field.value ?? "none"}
            onValueChange={field.onChange}
            hint={hasChildren ? "It has sub-categories, so it stays top-level" : undefined}
            options={[
              { value: "none", label: "Nothing (top-level)" },
              ...(hasChildren ? [] : parentOptions.map((p) => ({ value: p.id, label: p.name }))),
            ]}
            error={errors.parentId?.message}
          />
        )}
      />
      <Controller
        control={form.control}
        name="colour"
        render={({ field }) => (
          <FieldShell label="Colour" error={errors.colour?.message} className="sm:col-span-2">
            {() => (
              <div role="radiogroup" aria-label="Colour" className="flex flex-wrap items-center gap-2">
                {SWATCHES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={field.value?.toLowerCase() === s.toLowerCase()}
                    aria-label={s}
                    onClick={() => field.onChange(s)}
                    className={cn(
                      "size-7 rounded-full border-2 border-transparent",
                      field.value?.toLowerCase() === s.toLowerCase() && "border-foreground ring-2 ring-background ring-inset",
                    )}
                    style={{ backgroundColor: s }}
                  />
                ))}
                <input
                  type="color"
                  value={field.value ?? SWATCHES[0]}
                  onChange={(e) => field.onChange(e.target.value)}
                  aria-label="Custom colour"
                  className="h-7 w-10 cursor-pointer rounded border bg-transparent"
                />
              </div>
            )}
          </FieldShell>
        )}
      />
      <div className="flex flex-col gap-3 sm:col-span-2">
        <FormError message={formError} />
        <div className="flex gap-2">
          <SubmitButton pending={pending}>{isEdit ? "Save category" : "Add category"}</SubmitButton>
          <Button type="button" variant="ghost" size="lg" className="h-10" onClick={onDone}>
            Back
          </Button>
        </div>
      </div>
    </form>
  );
}
