/** Plain option shapes passed from server pages to client forms. */
export interface AccountOption {
  id: string;
  name: string;
  nature: "asset" | "liability";
  type: string;
  isActive: boolean;
}

export interface CategoryGroupOption {
  id: string;
  name: string;
  colour: string | null;
  children: Array<{ id: string; name: string }>;
}

export interface CategoryOptions {
  expense: CategoryGroupOption[];
  income: CategoryGroupOption[];
}
