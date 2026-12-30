# Mobile forms and exact monetary inputs

Product forms display unit prices in rupees while the backend stores prices in integer paise. The form keeps all numeric input as text until validation and submission.

## How TradeLedger handles money

The `parseMoneyMinor` utility in `src/utils/money.ts` validates a decimal input and converts it using integer arithmetic. For example, `39.95` becomes `3995` paise. Amounts with more than two decimal places, negative amounts and values outside the safe integer range are rejected. Formatters convert minor-unit integers back to exact display text.

Product discounts have explicit modes. A percentage is kept as an exact decimal string and fixed discounts use integer minor units. Changing the discount mode clears its previous input so a percentage is not reinterpreted as a rupee amount.

On edits, the frontend compares the validated values with their original record. It sends only changed fields to the PATCH endpoint. Product names, unit prices and default discounts can be changed for future use while existing transactions retain their historical snapshots.

The `npm run test:frontend` command tests these rules and the public API URL configuration.
