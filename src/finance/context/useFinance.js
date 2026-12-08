// src/finance/context/useFinance.js
import { useContext } from "react";
import { FinanceContext } from "./financeContextObject";

export function useFinance() {
  return useContext(FinanceContext);
}
