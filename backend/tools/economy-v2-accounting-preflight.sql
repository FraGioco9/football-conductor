-- #1068 / #1231: read-only inventory of legacy accounting before the whole-CC migration.
-- Run on a consistent game database snapshot. Amounts with a *_base suffix are in 1,000 CC.
WITH metrics(metric, value) AS (
 SELECT 'season_number', season_number FROM world_state WHERE id=1
 UNION ALL SELECT 'season_day', day FROM world_state WHERE id=1
 UNION ALL SELECT 'season_phase', phase FROM world_state WHERE id=1
 UNION ALL SELECT 'opening_world_staged', COUNT(*) FROM opening_world_staging
 UNION ALL SELECT 'ledger_posting_enabled', COALESCE((SELECT posting_enabled FROM economic_control WHERE id=1),0)
 UNION ALL SELECT 'ledger_transactions', COUNT(*) FROM economic_transactions
 UNION ALL SELECT 'ledger_entries', COUNT(*) FROM economic_entries
 UNION ALL SELECT 'ledger_reversals', COUNT(*) FROM economic_transactions WHERE reversal_of IS NOT NULL
 UNION ALL SELECT 'ledger_policies_above_whole_cc_limit', COUNT(*) FROM economic_policy_versions
  WHERE issuance_limit_cc>1000000000
 UNION ALL SELECT 'legacy_player_terms_above_whole_cc_limit', COUNT(*) FROM player_signed_contracts
  WHERE policy_version<>'C1-genesis-provisional' AND maximum_cc>1000000000
 UNION ALL SELECT 'ledger_invalid_transactions', COUNT(*) FROM (
  SELECT t.id FROM economic_transactions t LEFT JOIN economic_entries e ON e.transaction_id=t.id
  GROUP BY t.id HAVING COUNT(e.transaction_id)<2 OR SUM(e.amount_cc)<>0
 )
 UNION ALL SELECT 'ledger_positive_balances_base', COALESCE(SUM(balance_cc),0)
  FROM economic_balances WHERE balance_cc>0
 UNION ALL SELECT 'ledger_negative_balances_base', COALESCE(SUM(balance_cc),0)
  FROM economic_balances WHERE balance_cc<0
 UNION ALL SELECT 'open_holds', COUNT(*) FROM economic_open_holds WHERE remaining_cc>0
 UNION ALL SELECT 'open_hold_amount_base', COALESCE(SUM(remaining_cc),0)
  FROM economic_open_holds WHERE remaining_cc>0
 UNION ALL SELECT 'overreleased_holds', COUNT(*) FROM economic_open_holds WHERE remaining_cc<0
 UNION ALL SELECT 'current_season_rewards_in_flight', COUNT(*)
  FROM world_state w JOIN economic_transactions t ON t.generation=w.generation AND t.season=w.season_number
  WHERE w.id=1 AND w.phase='active' AND t.purpose='REWARD'
  AND NOT EXISTS(SELECT 1 FROM season_admin_events a WHERE a.season_number=w.season_number
   AND a.event_id='rewards:56' AND a.status='completed')
 UNION ALL SELECT 'payroll_runs', COUNT(*) FROM payroll_runs
 UNION ALL SELECT 'incomplete_payroll_runs', COUNT(*) FROM payroll_runs r
  WHERE NOT EXISTS (SELECT 1 FROM payroll_run_milestones m WHERE m.run_id=r.id AND m.kind='completed')
 UNION ALL SELECT 'payroll_outstanding_base', COALESCE(SUM(outstanding_cc),0) FROM payroll_claim_outstanding
 UNION ALL SELECT 'overpaid_payroll_claims', COUNT(*) FROM payroll_claim_outstanding WHERE outstanding_cc<0
 UNION ALL SELECT 'active_legacy_player_contracts', COUNT(*) FROM player_signed_contracts
  WHERE closed_tick IS NULL AND policy_version<>'C1-genesis-provisional'
 UNION ALL SELECT 'active_legacy_player_salary_base', COALESCE(SUM(annual_salary_cc),0)
  FROM player_signed_contracts WHERE closed_tick IS NULL AND policy_version<>'C1-genesis-provisional'
 UNION ALL SELECT 'active_provisional_player_contracts', COUNT(*) FROM player_signed_contracts
  WHERE closed_tick IS NULL AND policy_version='C1-genesis-provisional'
 UNION ALL SELECT 'active_provisional_player_salary_cc', COALESCE(SUM(annual_salary_cc),0)
  FROM player_signed_contracts WHERE closed_tick IS NULL AND policy_version='C1-genesis-provisional'
 UNION ALL SELECT 'active_provisional_contracts_with_payroll', COUNT(*) FROM player_signed_contracts c
  WHERE c.closed_tick IS NULL AND c.policy_version='C1-genesis-provisional'
  AND EXISTS (SELECT 1 FROM payroll_claims p WHERE p.contract_id=c.id)
)
SELECT metric, CAST(value AS TEXT) AS value FROM metrics ORDER BY metric;
