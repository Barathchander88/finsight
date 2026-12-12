/**
 * The default category tree (PRD §8.4). Mirrors private.seed_default_categories
 * in supabase/migrations/20261210202110_foundation.sql, which copies it to each
 * new user. Used here for the development preview and for tests.
 */
export interface DefaultCategoryGroup {
  key: string;
  name: string;
  colour: string;
  icon: string;
  children: Array<{ key: string; name: string }>;
}

export const DEFAULT_EXPENSE_GROUPS: DefaultCategoryGroup[] = [
  {
    key: "housing",
    name: "Housing",
    colour: "#1F8FC6",
    icon: "house",
    children: [
      { key: "rent", name: "Rent" },
      { key: "maintenance", name: "Maintenance" },
      { key: "utilities", name: "Utilities" },
    ],
  },
  {
    key: "food",
    name: "Food",
    colour: "#A3522A",
    icon: "utensils",
    children: [
      { key: "groceries", name: "Groceries" },
      { key: "restaurant", name: "Restaurant" },
      { key: "ordering", name: "Ordering food" },
    ],
  },
  {
    key: "transport",
    name: "Transportation",
    colour: "#6A58B8",
    icon: "car",
    children: [
      { key: "fuel", name: "Fuel" },
      { key: "public", name: "Public transportation" },
      { key: "cab", name: "Cab" },
      { key: "vehicle", name: "Vehicle maintenance" },
    ],
  },
  {
    key: "lifestyle",
    name: "Lifestyle",
    colour: "#B8236F",
    icon: "shopping-bag",
    children: [
      { key: "shopping", name: "Shopping" },
      { key: "entertainment", name: "Entertainment" },
      { key: "subscriptions", name: "Subscriptions" },
    ],
  },
  {
    key: "family",
    name: "Family",
    colour: "#A87C00",
    icon: "users",
    children: [
      { key: "parents", name: "Parents" },
      { key: "relatives", name: "Relatives" },
      { key: "household", name: "Household support" },
    ],
  },
  {
    key: "financial",
    name: "Financial",
    colour: "#7E8279",
    icon: "landmark",
    children: [
      { key: "loan-interest", name: "Loan interest" },
      { key: "bank-charges", name: "Bank charges" },
      { key: "insurance", name: "Insurance" },
    ],
  },
  {
    key: "personal",
    name: "Personal",
    colour: "#5E8A1A",
    icon: "heart-pulse",
    children: [
      { key: "healthcare", name: "Healthcare" },
      { key: "education", name: "Education" },
      { key: "fitness", name: "Fitness" },
    ],
  },
];

export const DEFAULT_INCOME_CATEGORIES: Array<{ key: string; name: string }> = [
  { key: "salary", name: "Salary" },
  { key: "freelance", name: "Freelance" },
  { key: "business", name: "Business" },
  { key: "rental", name: "Rental income" },
  { key: "interest", name: "Interest" },
  { key: "dividends", name: "Dividends" },
  { key: "gifts", name: "Gifts" },
  { key: "reimbursements", name: "Reimbursements" },
  { key: "other", name: "Other income" },
];

export const INCOME_CATEGORY_COLOUR = "#5E8A1A";
