# Experimental economy simulation

R14-G aggregate-model port. No database, credentials, network calls or deployment in the simulator. Historical PR smoke tests used five seasons; the workflow is now manual-only and uses 75 seasons, 30 burn-in and three fixed seeds. Manual dispatch of a new workflow may require its presence on the default branch. Do not merge solely to run it.

Outputs: annual.csv and result.json per seed. Rewards are representative fixed status budgets in millions CC. Career records include only retired players activated from burn-in through seasons minus 25; empty samples are not prices. No actual payments, position constraints, dynamic status, full attribute XP, or certified valuation. Salary cap 95%, S46 reserve and contract lengths are experimental. Do not update Academy prices from smoke results. Merge HOLD.
