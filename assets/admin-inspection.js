/* #788/#792: protected inspection and narrow pre-activation sporting reset. */
(()=>{'use strict';
const keys=["reset","economy","economyDescription","resetDescription","refresh","checking","categories","sporting","players","contracts","protected","preview","previewTitle","previewOnly","category","records","confirm","overview","clubs","wallets","rewards","payroll","ledger","reserve","treasuries","walletTotal","netIssued","reconciliation","clubCount","held","available","walletCount","pending","configuredRewards","transactions","denied","failed","uninitialized","active","frozen","core_checked","not_implemented","policy","season","day","preview_only","economic_generation_guard","contract_schema_incomplete","contract_generation_guard","sporting_history_protected","reset_prerequisites","reset_in_progress","population_rebuild_not_implemented","contract_history_protected","economic_history_protected","integrityOK","integrityError","back"],translations={"en":["Reset","Economy","Inspect balances and settlement","Preview world reset","Refresh","Checking access…","Reset categories","Sporting world","Players","Contracts","Accounts, licenses and permanent economic records are protected.","Preview reset","Reset preview","Preview only. No data will be modified.","Category","Records","Confirm reset","Overview","Clubs","Wallets","Rewards","Payroll","Ledger","Platform reserve","Club treasuries","User wallets","Net CC issued","Reconciliation","Provisioned clubs","Held","Available","Wallets","Authoritative data not available yet.","Configured rewards","Transactions","Access denied.","Unable to load data.","Not initialized","Active","Frozen","Core checked","Not implemented","Policy","Season","Day","Preview only","Economy blocks generation reset","Contract schema incomplete","Contract history blocks generation reset","Sporting history protected","Reset prerequisites not met","Reset in progress","Population rebuild not implemented","Contract history protected","Economic history protected","Core integrity OK","Integrity discrepancy","Back to Admin"],"it":["Reset","Economia","Consulta saldi e pagamenti","Anteprima reset del mondo","Aggiorna","Verifica accesso…","Categorie di reset","Mondo sportivo","Giocatori","Contratti","Account, licenze e registrazioni economiche permanenti sono protetti.","Anteprima reset","Anteprima reset","Solo anteprima. Nessun dato sarà modificato.","Categoria","Record","Conferma reset","Panoramica","Club","Wallet","Premi","Stipendi","Registro","Riserva piattaforma","Tesorerie club","Wallet utenti","CC netti emessi","Riconciliazione","Club con conto","Vincolato","Disponibile","Wallet","Dati autorevoli non ancora disponibili.","Premi configurati","Transazioni","Accesso negato.","Impossibile caricare i dati.","Non inizializzato","Attivo","Bloccato","Controllo contabile","Non implementato","Configurazione","Stagione","Giorno","Solo anteprima","L’economia blocca il reset","Schema contratti incompleto","Lo storico contratti blocca il reset","Storico sportivo protetto","Prerequisiti non soddisfatti","Reset in corso","Rigenerazione non implementata","Storico contratti protetto","Storico economico protetto","Integrità contabile OK","Anomalia contabile","Torna ad Admin"],"de":["Reset","Wirtschaft","Salden und Zahlungen prüfen","Welt-Reset prüfen","Aktualisieren","Zugriff wird geprüft…","Reset-Kategorien","Sportwelt","Spieler","Verträge","Konten, Lizenzen und dauerhafte Wirtschaftsdaten sind geschützt.","Reset-Vorschau","Reset-Vorschau","Nur Vorschau. Keine Daten werden geändert.","Kategorie","Datensätze","Reset bestätigen","Übersicht","Vereine","Wallets","Prämien","Gehälter","Journal","Plattformreserve","Vereinskassen","Nutzer-Wallets","Netto-CC-Ausgabe","Abgleich","Vereine mit Konto","Gebunden","Verfügbar","Wallets","Verbindliche Daten noch nicht verfügbar.","Konfigurierte Prämien","Transaktionen","Zugriff verweigert.","Daten konnten nicht geladen werden.","Nicht initialisiert","Aktiv","Gesperrt","Kern geprüft","Nicht implementiert","Konfiguration","Saison","Tag","Nur Vorschau","Wirtschaft blockiert Reset","Vertragsschema unvollständig","Vertragshistorie blockiert Reset","Sporthistorie geschützt","Voraussetzungen fehlen","Reset läuft","Neuaufbau nicht implementiert","Vertragshistorie geschützt","Finanzhistorie geschützt","Kernintegrität OK","Integritätsabweichung","Zurück zu Admin"],"es":["Reinicio","Economía","Consultar saldos y pagos","Previsualizar reinicio del mundo","Actualizar","Comprobando acceso…","Categorías de reinicio","Mundo deportivo","Jugadores","Contratos","Las cuentas, las licencias y los registros económicos permanentes están protegidos.","Previsualizar reinicio","Vista previa","Solo vista previa. No se modificarán datos.","Categoría","Registros","Confirmar reinicio","Resumen","Clubes","Monederos","Premios","Salarios","Libro mayor","Reserva de plataforma","Tesorerías de clubes","Monederos de usuarios","CC netos emitidos","Conciliación","Clubes con cuenta","Retenido","Disponible","Monederos","Datos oficiales aún no disponibles.","Premios configurados","Transacciones","Acceso denegado.","No se pudieron cargar los datos.","Sin inicializar","Activo","Bloqueado","Núcleo comprobado","No implementado","Configuración","Temporada","Día","Solo vista previa","La economía bloquea el reinicio","Esquema de contratos incompleto","El historial contractual bloquea el reinicio","Historial deportivo protegido","Requisitos no cumplidos","Reinicio en curso","Regeneración no implementada","Historial contractual protegido","Historial económico protegido","Integridad contable OK; comprobaciones pendientes","Discrepancia de integridad","Volver a Admin"],"fr":["Réinitialisation","Économie","Consulter les soldes et paiements","Prévisualiser la réinitialisation","Actualiser","Vérification de l’accès…","Catégories","Monde sportif","Joueurs","Contrats","Les comptes, les licences et les données économiques permanentes sont protégés.","Prévisualiser","Aperçu","Aperçu uniquement. Aucune donnée ne sera modifiée.","Catégorie","Enregistrements","Confirmer","Vue d’ensemble","Clubs","Portefeuilles","Primes","Salaires","Journal","Réserve de la plateforme","Trésoreries des clubs","Portefeuilles utilisateurs","CC nets émis","Rapprochement","Clubs avec compte","Bloqué","Disponible","Portefeuilles","Données officielles pas encore disponibles.","Primes configurées","Transactions","Accès refusé.","Impossible de charger les données.","Non initialisé","Actif","Bloqué","Noyau vérifié","Non implémenté","Configuration","Saison","Jour","Aperçu uniquement","L’économie bloque la réinitialisation","Schéma contractuel incomplet","L’historique des contrats bloque la réinitialisation","Historique sportif protégé","Prérequis non satisfaits","Réinitialisation en cours","Reconstruction non implémentée","Historique contractuel protégé","Historique économique protégé","Intégrité comptable OK","Écart d’intégrité","Retour à Admin"]};
const extraKeys=["club","balance","date","purpose","debit","credit","amount","previous","next","emptyLedger","stale","records"],extra={"en":["Club","Balance","Date","Purpose","Debit","Credit","CC","Previous","Next","No transactions","Data changed. Refresh to continue.","Records in scope (not deletion counts)"],"it":["Club","Saldo","Data","Causale","Addebito","Accredito","CC","Precedente","Successiva","Nessuna transazione","Dati cambiati. Aggiorna per continuare.","Record nella categoria (non da eliminare)"],"de":["Verein","Saldo","Datum","Zweck","Soll","Haben","CC","Zurück","Weiter","Keine Transaktionen","Daten geändert. Bitte aktualisieren.","Datensätze im Bereich (keine Löschzahlen)"],"es":["Club","Saldo","Fecha","Concepto","Débito","Crédito","CC","Anterior","Siguiente","Sin transacciones","Datos modificados. Actualiza para continuar.","Registros de la categoría (no eliminaciones)"],"fr":["Club","Solde","Date","Motif","Débit","Crédit","CC","Précédent","Suivant","Aucune transaction","Données modifiées. Actualisez pour continuer.","Enregistrements de la catégorie (pas de suppressions)"]};
const doc=document,host=doc.querySelector('#app-admin'),root=host?.querySelector('[data-admin-inspection]');
const executionCopy={"en":{"downloadEvidence":"Save retained evidence","saveEvidence":"Save the evidence file before confirming.","resetDone":"World reset to Season 0.","sporting_reset_unavailable":"Sporting reset prerequisites or retained evidence unavailable.","resetPrompt":"This deletes all test sporting history. Players, accounts, licenses and permanent economic data are retained. Save the evidence file first, then type RESET SEASON 0."},"it":{"downloadEvidence":"Salva prova di conservazione","saveEvidence":"Salva il file di verifica prima di confermare.","resetDone":"Mondo riportato alla Stagione 0.","sporting_reset_unavailable":"Prerequisiti del reset o prova di conservazione non disponibili.","resetPrompt":"Elimina tutto lo storico sportivo di test. Giocatori, account, licenze e dati economici permanenti restano. Salva prima il file di verifica, poi digita RESET SEASON 0."},"de":{"downloadEvidence":"Nachweis speichern","saveEvidence":"Nachweisdatei vor der Bestätigung speichern.","resetDone":"Welt auf Saison 0 zurückgesetzt.","sporting_reset_unavailable":"Reset-Voraussetzungen oder Erhaltungsnachweis fehlen.","resetPrompt":"Löscht die gesamte Sport-Testhistorie. Spieler, Konten, Lizenzen und dauerhafte Finanzdaten bleiben erhalten. Zuerst den Nachweis speichern, dann RESET SEASON 0 eingeben."},"es":{"downloadEvidence":"Guardar evidencia","saveEvidence":"Guarda el archivo antes de confirmar.","resetDone":"Mundo restablecido a la temporada 0.","sporting_reset_unavailable":"Requisitos o evidencia de conservación no disponibles.","resetPrompt":"Elimina todo el historial deportivo de prueba. Se conservan jugadores, cuentas, licencias y datos económicos permanentes. Guarda primero la evidencia y escribe RESET SEASON 0."},"fr":{"downloadEvidence":"Enregistrer la preuve","saveEvidence":"Enregistrez le fichier avant de confirmer.","resetDone":"Monde réinitialisé à la saison 0.","sporting_reset_unavailable":"Prérequis ou preuve de conservation indisponibles.","resetPrompt":"Supprime tout l’historique sportif de test. Les joueurs, comptes, licences et données économiques permanentes sont conservés. Enregistrez la preuve puis saisissez RESET SEASON 0."}};
const resetCopy={en:{blockers:'Reset blockers',close:'Close'},it:{blockers:'Blocchi del reset',close:'Chiudi'},de:{blockers:'Reset-Sperren',close:'Schließen'},es:{blockers:'Bloqueos del reinicio',close:'Cerrar'},fr:{blockers:'Blocages de la réinitialisation',close:'Fermer'}};
const monitoringCopy={"en":{"genesisStatus":"Genesis status","plannedGenesis":"Planned initial capital","issuedGenesis":"Initial capital issued","clubCapital":"Club capital credited","fundedClubs":"Funded clubs","plannedFreeReserve":"Planned free reserve","reserveBalance":"Reserve balance","reserveHeld":"Reserve held","reserveAvailable":"Reserve available","forecast":"Forecast (DRAFT)","credited":"Credited","earned":"Recorded earned","paid":"Paid in period","outstanding":"Outstanding now","arrears":"Arrears now","technicalPending":"Technical pending","completedClubs":"Completed clubs","sealedClubs":"Recorded clubs","state":"Status","unavailable":"Unavailable","funded":"Funded","funding":"Funding in progress","prepared":"Prepared","scheduled":"Scheduled","not_scheduled":"Not scheduled","settlement_pending":"Settlement pending","recorded":"Completion recorded","mismatch":"Discrepancy","domain_verified":"Current payday verified","outside_payday":"Outside payday; historical records only","domainReconciliation":"Domain reconciliation","payrollNote":"Earned and outstanding are attributed to the original payday; paid includes arrears settled in the payment period. Incomplete club coverage means partial amounts.","rewardsNote":"Forecast is the configured budget, not money received. Recorded completion is not a fresh reconciliation."},"it":{"genesisStatus":"Stato capitale iniziale","plannedGenesis":"Capitale iniziale previsto","issuedGenesis":"Capitale iniziale emesso","clubCapital":"Capitale accreditato ai club","fundedClubs":"Club finanziati","plannedFreeReserve":"Riserva libera prevista","reserveBalance":"Saldo riserva","reserveHeld":"Riserva vincolata","reserveAvailable":"Riserva disponibile","forecast":"Previsione (DRAFT)","credited":"Accreditati","earned":"Maturati registrati","paid":"Pagati nel periodo","outstanding":"Da pagare oggi","arrears":"Arretrati attuali","technicalPending":"In sospeso tecnico","completedClubs":"Club completati","sealedClubs":"Club registrati","state":"Stato","unavailable":"Non disponibile","funded":"Finanziato","funding":"Finanziamento in corso","prepared":"Preparato","scheduled":"Previsto","not_scheduled":"Non programmato","settlement_pending":"Pagamento in attesa","recorded":"Completamento registrato","mismatch":"Anomalia","domain_verified":"Payday attuale verificato","outside_payday":"Fuori payday; solo storico registrato","domainReconciliation":"Riconciliazione di dominio","payrollNote":"Maturati e debito residuo sono attribuiti al payday originario; i pagati includono arretrati saldati nel periodo. Copertura incompleta dei club = importi parziali.","rewardsNote":"La previsione è il budget configurato, non denaro ricevuto. Il completamento registrato non è una nuova riconciliazione."},"de":{"genesisStatus":"Genesis-Status","plannedGenesis":"Geplantes Startkapital","issuedGenesis":"Ausgegebenes Startkapital","clubCapital":"Vereinskapital gutgeschrieben","fundedClubs":"Finanzierte Vereine","plannedFreeReserve":"Geplante freie Reserve","reserveBalance":"Reservesaldo","reserveHeld":"Gebundene Reserve","reserveAvailable":"Verfügbare Reserve","forecast":"Prognose (DRAFT)","credited":"Gutgeschrieben","earned":"Erfasst verdient","paid":"Im Zeitraum bezahlt","outstanding":"Aktuell offen","arrears":"Aktuelle Rückstände","technicalPending":"Technisch ausstehend","completedClubs":"Abgeschlossene Vereine","sealedClubs":"Erfasste Vereine","state":"Status","unavailable":"Nicht verfügbar","funded":"Finanziert","funding":"Finanzierung läuft","prepared":"Vorbereitet","scheduled":"Geplant","not_scheduled":"Nicht geplant","settlement_pending":"Abrechnung ausstehend","recorded":"Abschluss erfasst","mismatch":"Abweichung","domain_verified":"Aktueller Zahltag geprüft","outside_payday":"Außerhalb Zahltag; nur Historie","domainReconciliation":"Fachlicher Abgleich","payrollNote":"Verdient und offen beziehen sich auf den ursprünglichen Zahltag; bezahlt enthält beglichene Rückstände. Unvollständige Vereinsabdeckung bedeutet Teilbeträge.","rewardsNote":"Prognose ist das geplante Budget, kein Zahlungseingang. Erfasster Abschluss ist kein neuer Abgleich."},"es":{"genesisStatus":"Estado inicial","plannedGenesis":"Capital inicial previsto","issuedGenesis":"Capital inicial emitido","clubCapital":"Capital abonado a clubes","fundedClubs":"Clubes financiados","plannedFreeReserve":"Reserva libre prevista","reserveBalance":"Saldo de reserva","reserveHeld":"Reserva retenida","reserveAvailable":"Reserva disponible","forecast":"Previsión (DRAFT)","credited":"Abonados","earned":"Devengados registrados","paid":"Pagados en el período","outstanding":"Pendiente actual","arrears":"Atrasos actuales","technicalPending":"Pendiente técnico","completedClubs":"Clubes completados","sealedClubs":"Clubes registrados","state":"Estado","unavailable":"No disponible","funded":"Financiado","funding":"Financiación en curso","prepared":"Preparado","scheduled":"Programado","not_scheduled":"No programado","settlement_pending":"Liquidación pendiente","recorded":"Finalización registrada","mismatch":"Discrepancia","domain_verified":"Día de pago verificado","outside_payday":"Fuera del día de pago; solo historial","domainReconciliation":"Conciliación de dominio","payrollNote":"Devengado y pendiente corresponden al día de pago original; pagado incluye atrasos liquidados en el período. Cobertura incompleta = importes parciales.","rewardsNote":"La previsión es el presupuesto configurado, no dinero recibido. La finalización registrada no es una nueva conciliación."},"fr":{"genesisStatus":"État initial","plannedGenesis":"Capital initial prévu","issuedGenesis":"Capital initial émis","clubCapital":"Capital versé aux clubs","fundedClubs":"Clubs financés","plannedFreeReserve":"Réserve libre prévue","reserveBalance":"Solde de réserve","reserveHeld":"Réserve bloquée","reserveAvailable":"Réserve disponible","forecast":"Prévision (DRAFT)","credited":"Crédités","earned":"Acquis enregistrés","paid":"Payés sur la période","outstanding":"Restant à payer","arrears":"Arriérés actuels","technicalPending":"En attente technique","completedClubs":"Clubs terminés","sealedClubs":"Clubs enregistrés","state":"État","unavailable":"Indisponible","funded":"Financé","funding":"Financement en cours","prepared":"Préparé","scheduled":"Programmé","not_scheduled":"Non programmé","settlement_pending":"Règlement en attente","recorded":"Achèvement enregistré","mismatch":"Écart","domain_verified":"Jour de paie vérifié","outside_payday":"Hors jour de paie ; historique seul","domainReconciliation":"Rapprochement métier","payrollNote":"Acquis et restant sont attribués au jour de paie d’origine ; payé inclut les arriérés réglés sur la période. Couverture incomplète = montants partiels.","rewardsNote":"La prévision est le budget configuré, non un encaissement. L’achèvement enregistré n’est pas un nouveau rapprochement."}};
const economyCopy={"en":{"circulation":"$CC in circulation","circulationNote":"Circulation is the combined balance of club treasuries and user wallets; platform reserve is excluded.","stock":"Total stock","accountCount":"Accounts checked","invalidTransactions":"Invalid transactions","invalidBalances":"Invalid balances","invalidHolds":"Invalid holds","nextPayday":"Next payday","payroll_pending":"Payroll pending","overdue":"Overdue","walletNote":"Aggregate balances only; individual wallet identities are not shown.","walletHeld":"Held","walletAvailable":"Available","netIssued":"Net $CC issued","noConfirmedPayday":"No confirmed payday"},"it":{"circulation":"$CC in circolazione","circulationNote":"La circolazione è il saldo complessivo di tesorerie dei club e wallet degli utenti; la riserva della piattaforma è esclusa.","stock":"Stock totale","accountCount":"Conti verificati","invalidTransactions":"Transazioni non valide","invalidBalances":"Saldi non validi","invalidHolds":"Vincoli non validi","nextPayday":"Prossimo payday","payroll_pending":"Stipendi in attesa","overdue":"In ritardo","walletNote":"Solo saldi aggregati; le identità dei singoli wallet non sono mostrate.","walletHeld":"Vincolato","walletAvailable":"Disponibile","netIssued":"$CC netti emessi","noConfirmedPayday":"Nessun payday confermato"},"de":{"circulation":"$CC im Umlauf","circulationNote":"Der Umlauf umfasst die Salden der Vereinskassen und Nutzer-Wallets; die Plattformreserve ist ausgeschlossen.","stock":"Gesamtbestand","accountCount":"Geprüfte Konten","invalidTransactions":"Ungültige Transaktionen","invalidBalances":"Ungültige Salden","invalidHolds":"Ungültige Bindungen","nextPayday":"Nächster Zahltag","payroll_pending":"Gehaltszahlung ausstehend","overdue":"Überfällig","walletNote":"Nur Gesamtsalden; einzelne Wallet-Identitäten werden nicht angezeigt.","walletHeld":"Gebunden","walletAvailable":"Verfügbar","netIssued":"Netto-$CC-Ausgabe","noConfirmedPayday":"Kein bestätigter Zahltag"},"es":{"circulation":"$CC en circulación","circulationNote":"La circulación es el saldo conjunto de las tesorerías de clubes y los monederos de usuarios; excluye la reserva de la plataforma.","stock":"Existencias totales","accountCount":"Cuentas comprobadas","invalidTransactions":"Transacciones no válidas","invalidBalances":"Saldos no válidos","invalidHolds":"Retenciones no válidas","nextPayday":"Próximo día de pago","payroll_pending":"Salarios pendientes","overdue":"Atrasado","walletNote":"Solo saldos agregados; no se muestran las identidades de los monederos individuales.","walletHeld":"Retenido","walletAvailable":"Disponible","netIssued":"$CC netos emitidos","noConfirmedPayday":"Ningún día de pago confirmado"},"fr":{"circulation":"$CC en circulation","circulationNote":"La circulation est le solde cumulé des trésoreries des clubs et des portefeuilles utilisateurs ; la réserve de la plateforme est exclue.","stock":"Stock total","accountCount":"Comptes vérifiés","invalidTransactions":"Transactions invalides","invalidBalances":"Soldes invalides","invalidHolds":"Blocages invalides","nextPayday":"Prochain jour de paie","payroll_pending":"Salaires en attente","overdue":"En retard","walletNote":"Soldes agrégés uniquement ; les identités des portefeuilles individuels ne sont pas affichées.","walletHeld":"Bloqué","walletAvailable":"Disponible","netIssued":"$CC nets émis","noConfirmedPayday":"Aucun jour de paie confirmé"}};
const filterCopy={"en":{"all":"All","country":"Country","ready":"Ready","accountKind":"Account type","reversalState":"Reversal status","unreversed":"Original (not reversed)","reversed":"Reversed original","reversal":"Reversal entry","fromUtc":"From (UTC)","toUtc":"To (UTC)","dateUtc":"Date (UTC)","applyFilters":"Apply filters","clearFilters":"Clear","noMatches":"No matching records","invalidFilters":"Check the filter values.","matches":"Matching clubs","CLUB_TREASURY":"Club treasury","USER_WALLET":"User wallet","PLATFORM_RESERVE":"Platform reserve","ISSUANCE_CONTROL":"Issuance control","GENESIS_RESERVE":"Initial reserve","ISSUE_RESERVE":"Reserve issuance","RETIRE_RESERVE":"Reserve retirement","CLUB_OPENING":"Club opening capital","REWARD":"Reward","PAYROLL_HUMAN":"Human agent payroll","PAYROLL_AI":"AI payroll","YOUTH_PURCHASE":"Youth purchase","PRIMARY_MANDATE_PURCHASE":"Primary mandate purchase","SPORTING_TRANSFER":"Sporting transfer","CAPITAL_PURCHASE":"Capital purchase","ARC_ACQUISITION":"Credit acquisition","MANDATE_TRADE":"Mandate trade","REVERSAL":"Reversal","country_BR":"Brazil","country_DE":"Germany","country_ENG":"England","country_ES":"Spain","country_FR":"France","country_IT":"Italy","country_NL":"Netherlands","country_PT":"Portugal"},"it":{"all":"Tutti","country":"Paese","ready":"Inizializzato","accountKind":"Tipo di conto","reversalState":"Stato storno","unreversed":"Originale non stornata","reversed":"Originale stornata","reversal":"Storno","fromUtc":"Da (UTC)","toUtc":"A (UTC)","dateUtc":"Data (UTC)","applyFilters":"Applica filtri","clearFilters":"Azzera","noMatches":"Nessun risultato","invalidFilters":"Controlla i valori dei filtri.","matches":"Club corrispondenti","CLUB_TREASURY":"Tesoreria club","USER_WALLET":"Wallet utente","PLATFORM_RESERVE":"Riserva piattaforma","ISSUANCE_CONTROL":"Controllo emissione","GENESIS_RESERVE":"Riserva iniziale","ISSUE_RESERVE":"Emissione riserva","RETIRE_RESERVE":"Ritiro riserva","CLUB_OPENING":"Capitale iniziale club","REWARD":"Premio","PAYROLL_HUMAN":"Stipendi agenti umani","PAYROLL_AI":"Stipendi AI","YOUTH_PURCHASE":"Acquisto vivaio","PRIMARY_MANDATE_PURCHASE":"Acquisto mandato primario","SPORTING_TRANSFER":"Trasferimento sportivo","CAPITAL_PURCHASE":"Acquisto capitale","ARC_ACQUISITION":"Acquisizione crediti","MANDATE_TRADE":"Scambio mandato","REVERSAL":"Storno","country_BR":"Brasile","country_DE":"Germania","country_ENG":"Inghilterra","country_ES":"Spagna","country_FR":"Francia","country_IT":"Italia","country_NL":"Paesi Bassi","country_PT":"Portogallo"},"de":{"all":"Alle","country":"Land","ready":"Initialisiert","accountKind":"Kontotyp","reversalState":"Stornierungsstatus","unreversed":"Original nicht storniert","reversed":"Storniertes Original","reversal":"Stornobuchung","fromUtc":"Von (UTC)","toUtc":"Bis (UTC)","dateUtc":"Datum (UTC)","applyFilters":"Filter anwenden","clearFilters":"Zurücksetzen","noMatches":"Keine passenden Einträge","invalidFilters":"Filterwerte prüfen.","matches":"Passende Vereine","CLUB_TREASURY":"Vereinskasse","USER_WALLET":"Nutzer-Wallet","PLATFORM_RESERVE":"Plattformreserve","ISSUANCE_CONTROL":"Ausgabekontrolle","GENESIS_RESERVE":"Startreserve","ISSUE_RESERVE":"Reserveausgabe","RETIRE_RESERVE":"Reserveeinzug","CLUB_OPENING":"Vereinsstartkapital","REWARD":"Prämie","PAYROLL_HUMAN":"Gehälter menschliche Agenten","PAYROLL_AI":"KI-Gehälter","YOUTH_PURCHASE":"Jugendkauf","PRIMARY_MANDATE_PURCHASE":"Erstmandatskauf","SPORTING_TRANSFER":"Sporttransfer","CAPITAL_PURCHASE":"Kapitalkauf","ARC_ACQUISITION":"Guthabenerwerb","MANDATE_TRADE":"Mandatshandel","REVERSAL":"Storno","country_BR":"Brasilien","country_DE":"Deutschland","country_ENG":"England","country_ES":"Spanien","country_FR":"Frankreich","country_IT":"Italien","country_NL":"Niederlande","country_PT":"Portugal"},"es":{"all":"Todos","country":"País","ready":"Inicializado","accountKind":"Tipo de cuenta","reversalState":"Estado de reversión","unreversed":"Original sin revertir","reversed":"Original revertido","reversal":"Asiento de reversión","fromUtc":"Desde (UTC)","toUtc":"Hasta (UTC)","dateUtc":"Fecha (UTC)","applyFilters":"Aplicar filtros","clearFilters":"Limpiar","noMatches":"No hay coincidencias","invalidFilters":"Comprueba los filtros.","matches":"Clubes coincidentes","CLUB_TREASURY":"Tesorería del club","USER_WALLET":"Monedero de usuario","PLATFORM_RESERVE":"Reserva de plataforma","ISSUANCE_CONTROL":"Control de emisión","GENESIS_RESERVE":"Reserva inicial","ISSUE_RESERVE":"Emisión de reserva","RETIRE_RESERVE":"Retiro de reserva","CLUB_OPENING":"Capital inicial del club","REWARD":"Premio","PAYROLL_HUMAN":"Salarios de agentes humanos","PAYROLL_AI":"Salarios de IA","YOUTH_PURCHASE":"Compra juvenil","PRIMARY_MANDATE_PURCHASE":"Compra de mandato primario","SPORTING_TRANSFER":"Traspaso deportivo","CAPITAL_PURCHASE":"Compra de capital","ARC_ACQUISITION":"Adquisición de créditos","MANDATE_TRADE":"Intercambio de mandato","REVERSAL":"Reversión","country_BR":"Brasil","country_DE":"Alemania","country_ENG":"Inglaterra","country_ES":"España","country_FR":"Francia","country_IT":"Italia","country_NL":"Países Bajos","country_PT":"Portugal"},"fr":{"all":"Tous","country":"Pays","ready":"Initialisé","accountKind":"Type de compte","reversalState":"État de contrepassation","unreversed":"Original non contrepassé","reversed":"Original contrepassé","reversal":"Contrepassation","fromUtc":"Du (UTC)","toUtc":"Au (UTC)","dateUtc":"Date (UTC)","applyFilters":"Appliquer les filtres","clearFilters":"Effacer","noMatches":"Aucun résultat","invalidFilters":"Vérifiez les filtres.","matches":"Clubs correspondants","CLUB_TREASURY":"Trésorerie du club","USER_WALLET":"Portefeuille utilisateur","PLATFORM_RESERVE":"Réserve de la plateforme","ISSUANCE_CONTROL":"Contrôle d’émission","GENESIS_RESERVE":"Réserve initiale","ISSUE_RESERVE":"Émission de réserve","RETIRE_RESERVE":"Retrait de réserve","CLUB_OPENING":"Capital initial du club","REWARD":"Prime","PAYROLL_HUMAN":"Salaires des agents humains","PAYROLL_AI":"Salaires IA","YOUTH_PURCHASE":"Achat de jeune","PRIMARY_MANDATE_PURCHASE":"Achat de mandat primaire","SPORTING_TRANSFER":"Transfert sportif","CAPITAL_PURCHASE":"Achat de capital","ARC_ACQUISITION":"Acquisition de crédits","MANDATE_TRADE":"Échange de mandat","REVERSAL":"Contrepassation","country_BR":"Brésil","country_DE":"Allemagne","country_ENG":"Angleterre","country_ES":"Espagne","country_FR":"France","country_IT":"Italie","country_NL":"Pays-Bas","country_PT":"Portugal"}};
const periodCopy={"en":{"humanPaid":"Paid to human agents","aiPaid":"Paid to AI / reserve","paidSplitNote":"Human agents and AI / reserve are components of paid wages, not additional expenses.","forecast":"Configured budget (DRAFT)","periodsLoading":"Loading periods…","periodsUnavailable":"Period data unavailable."},"it":{"humanPaid":"Pagati ad agenti umani","aiPaid":"Pagati ad AI / riserva","paidSplitNote":"Agenti umani e AI / riserva sono componenti degli stipendi pagati, non spese aggiuntive.","forecast":"Budget configurato (DRAFT)","periodsLoading":"Caricamento periodi…","periodsUnavailable":"Dati del periodo non disponibili."},"de":{"humanPaid":"An menschliche Agenten bezahlt","aiPaid":"An KI / Reserve bezahlt","paidSplitNote":"Menschliche Agenten und KI / Reserve sind Bestandteile der gezahlten Gehälter, keine zusätzlichen Ausgaben.","forecast":"Konfiguriertes Budget (DRAFT)","periodsLoading":"Zeiträume werden geladen…","periodsUnavailable":"Zeitraumdaten nicht verfügbar."},"es":{"humanPaid":"Pagados a agentes humanos","aiPaid":"Pagados a IA / reserva","paidSplitNote":"Agentes humanos e IA / reserva son componentes de los salarios pagados, no gastos adicionales.","forecast":"Presupuesto configurado (DRAFT)","periodsLoading":"Cargando períodos…","periodsUnavailable":"Datos del período no disponibles."},"fr":{"humanPaid":"Versés aux agents humains","aiPaid":"Versés à l’IA / réserve","paidSplitNote":"Les agents humains et l’IA / réserve sont des composantes des salaires versés, et non des dépenses supplémentaires.","forecast":"Budget configuré (DRAFT)","periodsLoading":"Chargement des périodes…","periodsUnavailable":"Données de période indisponibles."}};
const text=k=>{const period=(periodCopy[doc.documentElement.lang]||periodCopy.en)[k];if(period)return period;const filtered=(filterCopy[doc.documentElement.lang]||filterCopy.en)[k];if(filtered)return filtered;const economic=(economyCopy[doc.documentElement.lang]||economyCopy.en)[k];if(economic)return economic;const monitored=(monitoringCopy[doc.documentElement.lang]||monitoringCopy.en)[k];if(monitored)return monitored;const copy=(resetCopy[doc.documentElement.lang]||resetCopy.en)[k];if(copy)return copy;const x=extraKeys.indexOf(k);if(x>=0)return (extra[doc.documentElement.lang]||extra.en)[x];const i=keys.indexOf(k);return i<0?k:(translations[doc.documentElement.lang]||translations.en)[i]};
const translate=()=>{doc.querySelectorAll('[data-inspection-copy]').forEach(n=>{n.textContent=text(n.dataset.inspectionCopy)});host?.querySelector('[data-admin-back]')?.setAttribute('aria-label',text('back'));};
for(const lang of Object.keys(resetCopy))Object.assign(resetCopy[lang],executionCopy[lang],{
 playersResetPrompt:'Delete all players and their contracts. Type RESET PLAYERS.',
 playersResetDone:'Players deleted.',
 player_reset_blocked:'Player reset blocked by protected records.'
});
Object.assign(resetCopy.it,{playersResetPrompt:'Elimina tutti i giocatori e i loro contratti. Digita RESET PLAYERS.',playersResetDone:'Giocatori eliminati.',player_reset_blocked:'Reset giocatori bloccato da record protetti.'});
Object.assign(resetCopy.de,{playersResetPrompt:'Alle Spieler und ihre Verträge löschen. RESET PLAYERS eingeben.',playersResetDone:'Spieler gelöscht.',player_reset_blocked:'Spieler-Reset durch geschützte Datensätze blockiert.'});
Object.assign(resetCopy.es,{playersResetPrompt:'Eliminar todos los jugadores y sus contratos. Escribe RESET PLAYERS.',playersResetDone:'Jugadores eliminados.',player_reset_blocked:'Reinicio de jugadores bloqueado por registros protegidos.'});
Object.assign(resetCopy.fr,{playersResetPrompt:'Supprimer tous les joueurs et leurs contrats. Saisissez RESET PLAYERS.',playersResetDone:'Joueurs supprimés.',player_reset_blocked:'Réinitialisation des joueurs bloquée par des données protégées.'});
const playerResetReasons={
 en:{player_reset_select_players_only:'Select Players only; contracts are deleted automatically.',player_reset_environment:'Player reset is available only in DEV or Preview.',player_reset_migration_0065_missing:'Database migration 0065 is missing. An authorized migration is required.',player_reset_contract_schema_missing:'The player contract schema is missing or incomplete.',population_rebuild_not_implemented:'This Worker does not expose deletion-only player reset. Check its version and database schema.'},
 it:{player_reset_select_players_only:'Seleziona solo Giocatori: i contratti vengono eliminati automaticamente.',player_reset_environment:'Il reset giocatori è disponibile solo in DEV o Preview.',player_reset_migration_0065_missing:'Manca la migrazione 0065 del database. È necessaria una migrazione autorizzata.',player_reset_contract_schema_missing:'Lo schema dei contratti è assente o incompleto.',population_rebuild_not_implemented:'Questo Worker non espone il reset di sola eliminazione. Verifica la versione e lo schema del database.'},
 de:{player_reset_select_players_only:'Nur Spieler auswählen; Verträge werden automatisch gelöscht.',player_reset_environment:'Spieler-Reset ist nur in DEV oder Preview verfügbar.',player_reset_migration_0065_missing:'Datenbankmigration 0065 fehlt. Eine autorisierte Migration ist erforderlich.',player_reset_contract_schema_missing:'Das Vertragsschema fehlt oder ist unvollständig.',population_rebuild_not_implemented:'Dieser Worker bietet keinen reinen Lösch-Reset. Version und Datenbankschema prüfen.'},
 es:{player_reset_select_players_only:'Selecciona solo Jugadores; los contratos se eliminan automáticamente.',player_reset_environment:'El reinicio de jugadores solo está disponible en DEV o Preview.',player_reset_migration_0065_missing:'Falta la migración 0065 de la base de datos. Se requiere una migración autorizada.',player_reset_contract_schema_missing:'Falta el esquema de contratos o está incompleto.',population_rebuild_not_implemented:'Este Worker no ofrece el reinicio de solo eliminación. Comprueba la versión y el esquema de la base de datos.'},
 fr:{player_reset_select_players_only:'Sélectionnez uniquement Joueurs ; les contrats sont supprimés automatiquement.',player_reset_environment:'La réinitialisation des joueurs est disponible uniquement en DEV ou Preview.',player_reset_migration_0065_missing:'La migration 0065 de la base de données est absente. Une migration autorisée est requise.',player_reset_contract_schema_missing:'Le schéma des contrats est absent ou incomplet.',population_rebuild_not_implemented:'Ce Worker ne propose pas la réinitialisation par suppression seule. Vérifiez sa version et le schéma de la base.'}
};
for(const lang of Object.keys(resetCopy))Object.assign(resetCopy[lang],playerResetReasons[lang]);
const contractsResetCopy={"en":{"contractsResetPrompt":"Delete disposable test contracts only. Players and mandates are retained. Type RESET CONTRACTS.","contractsResetDone":"Test contracts deleted.","contract_reset_select_contracts_only":"Select Contracts only.","contract_reset_environment":"Contract reset is available only in DEV or Preview.","contract_reset_world":"Contract reset requires an unstarted Season 0.","contract_reset_evidence":"Opening, sporting, financial or signing evidence blocks contract reset.","contract_reset_unavailable":"Contract reset prerequisites unavailable.","contract_reset_blocked":"Contract reset blocked by protected records.","stale_reset_preview":"Reset preview expired or changed. Preview again."},"it":{"contractsResetPrompt":"Elimina solo i contratti di test. Giocatori e mandati vengono conservati. Digita RESET CONTRACTS.","contractsResetDone":"Contratti di test eliminati.","contract_reset_select_contracts_only":"Seleziona solo Contratti.","contract_reset_environment":"Il reset contratti è disponibile solo in DEV o Preview.","contract_reset_world":"Il reset contratti richiede la Stagione 0 non avviata.","contract_reset_evidence":"Evidenze di apertura, sportive, finanziarie o di firma bloccano il reset contratti.","contract_reset_unavailable":"Prerequisiti del reset contratti non disponibili.","contract_reset_blocked":"Reset contratti bloccato da record protetti.","stale_reset_preview":"Anteprima scaduta o modificata. Ripeti l’anteprima."},"de":{"contractsResetPrompt":"Nur Testverträge löschen. Spieler und Mandate bleiben erhalten. RESET CONTRACTS eingeben.","contractsResetDone":"Testverträge gelöscht.","contract_reset_select_contracts_only":"Nur Verträge auswählen.","contract_reset_environment":"Vertrags-Reset nur in DEV oder Preview verfügbar.","contract_reset_world":"Vertrags-Reset erfordert eine nicht gestartete Saison 0.","contract_reset_evidence":"Eröffnungs-, Sport-, Finanz- oder Signaturnachweise blockieren den Vertrags-Reset.","contract_reset_unavailable":"Voraussetzungen für den Vertrags-Reset fehlen.","contract_reset_blocked":"Vertrags-Reset durch geschützte Datensätze blockiert.","stale_reset_preview":"Vorschau abgelaufen oder geändert. Erneut prüfen."},"es":{"contractsResetPrompt":"Elimina solo contratos de prueba. Se conservan jugadores y mandatos. Escribe RESET CONTRACTS.","contractsResetDone":"Contratos de prueba eliminados.","contract_reset_select_contracts_only":"Selecciona solo Contratos.","contract_reset_environment":"Reinicio de contratos disponible solo en DEV o Preview.","contract_reset_world":"El reinicio requiere una temporada 0 sin iniciar.","contract_reset_evidence":"Las evidencias iniciales, deportivas, financieras o de firma bloquean el reinicio.","contract_reset_unavailable":"Requisitos del reinicio de contratos no disponibles.","contract_reset_blocked":"Reinicio de contratos bloqueado por registros protegidos.","stale_reset_preview":"Vista previa caducada o modificada. Previsualiza de nuevo."},"fr":{"contractsResetPrompt":"Supprime uniquement les contrats de test. Les joueurs et mandats sont conservés. Saisis RESET CONTRACTS.","contractsResetDone":"Contrats de test supprimés.","contract_reset_select_contracts_only":"Sélectionnez uniquement Contrats.","contract_reset_environment":"Réinitialisation des contrats uniquement en DEV ou Preview.","contract_reset_world":"La réinitialisation exige une saison 0 non démarrée.","contract_reset_evidence":"Les preuves d’ouverture, sportives, financières ou de signature bloquent la réinitialisation.","contract_reset_unavailable":"Prérequis de réinitialisation indisponibles.","contract_reset_blocked":"Réinitialisation bloquée par des données protégées.","stale_reset_preview":"Aperçu expiré ou modifié. Recommencez l’aperçu."}};
for(const lang of Object.keys(resetCopy))Object.assign(resetCopy[lang],contractsResetCopy[lang]);
translate();if(!root){
 // Directory visibility is painted atomically by the shared Admin controller.
 new MutationObserver(translate).observe(doc.documentElement,{attributes:true,attributeFilter:['lang']});return
}
const el=q=>root.querySelector(q),all=q=>Array.from(root.querySelectorAll(q)),content=el('[data-inspection-content]'),status=el('[data-inspection-summary]'),mode=root.dataset.adminInspection;
let token=0,allowed=false,busy=false,summary=null,reconciliation=null,preview=null,statusKey='checking',evidenceExported=false;
const pages={clubs:{data:null,history:[],cursor:null,filters:{},error:null},ledger:{data:null,history:[],cursor:null,filters:{},error:null}};
const dropdowns=[];
let displayedWorld=null;
const paydayControls=new Map();
let periodData=null,periodStart=null,periodGeneration=null,periodStatus='',periodLoading=false;
const paintSummary=()=>{status.dataset.inspectionState=statusKey||'world';status.textContent=statusKey==='checking'?'':statusKey?text(statusKey):(preview?.scopes.includes('players')||preview?.scopes.includes('contracts'))&&!preview.executable&&preview.blockers.length?preview.blockers.map(text).join(' · '):displayedWorld?text('season')+' '+displayedWorld.seasonNumber+' · '+text('day')+' '+displayedWorld.day:'—';status.removeAttribute('data-inspection-copy')};
const setStatus=k=>{statusKey=k;paintSummary()};
const number=v=>v===null||v===undefined?'—':new Intl.NumberFormat(doc.documentElement.lang||'en').format(BigInt(v));
// Accounting inspection deliberately retains exact localized values (not compact estimates).
const money=v=>v===null||v===undefined?'—':number(v)+' '+(window.fcMarketValue?.PUBLIC_CURRENCY?.symbol??'$CC');
// A missing category is not a recorded balance. Zero wallets contributes
// zero to the aggregate only after club accounts and policy are observable.
function circulatingCc(data,clubs,wallet){
 if(data.status==='uninitialized'||clubs?.balanceCc==null||!wallet)return null;
 if(wallet.balanceCc==null&&wallet.count!==0)return null;
 return BigInt(clubs.balanceCc)+BigInt(wallet.balanceCc??'0');
}
function matchingEconomySnapshots(a,b){
 const valid=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
 return valid(a?.checkpoint)&&a.checkpoint===b?.checkpoint&&(a.domainCheckpoint===null||valid(a.domainCheckpoint))&&a.domainCheckpoint===b?.domainCheckpoint;
}
const staleEconomy=()=>Object.assign(Error('stale_economy_snapshot'),{status:409});
const world=w=>{displayedWorld=w;paintSummary()};
const setValue=(key,value)=>all('[data-inspection-value="'+key+'"]').forEach(n=>{n.textContent=value;n.title=value});
const request=async(path,options={})=>{const res=await fetch(path,{credentials:'same-origin',cache:'no-store',...options});if(!res.ok){if(res.status===401)window.fcInboxNavigation?.clear();const e=Error('request');e.status=res.status;if(['/api/admin/players/reset','/api/admin/contracts/reset'].includes(path)&&res.status===409)e.code=(await res.json().catch(()=>null))?.error?.code;throw e}const data=await res.json();window.fcInboxNavigation?.accept(data);return data};
const economyRequest=async path=>{
 const data=await request(path);
 if(data?.ccDenomination!=='cc-denomination-v2')throw Error('invalid_economy_denomination');
 return data;
};
const showAccess=(base,pageAccess)=>{host.dataset.adminAccess=pageAccess?'granted':'denied';host.hidden=!pageAccess;window.fcAdminAccess=base;window.dispatchEvent(new CustomEvent('fc:admin-access',{detail:base}))};
const sync=()=>{root.setAttribute('aria-busy',String(busy));if(mode==='economy')root.dataset.inspectionHydrating=String(busy&&!summary);all('[data-inspection-filter],[data-inspection-apply],[data-inspection-clear]').forEach(n=>n.disabled=!allowed||busy||statusKey==='stale');dropdowns.forEach(update=>update());paintPaydayControls();if(mode==='economy')for(const kind of ['clubs','ledger'])paintListControls(kind);all('[data-inspection-scope]').forEach(n=>n.disabled=!allowed||busy);const b=el('[data-inspection-preview]');if(b)b.disabled=!allowed||busy||!all('[data-inspection-scope]:checked').length;el('[data-inspection-refresh]').disabled=busy;const confirm=el('[data-inspection-copy="confirm"],[data-inspection-copy="downloadEvidence"]');if(confirm){confirm.disabled=!allowed||busy||preview?.executable!==true;const k=preview?.executable&&preview.retainedEvidence&&!evidenceExported?'downloadEvidence':'confirm';confirm.dataset.inspectionCopy=k;confirm.textContent=text(k)}};
function renderList(kind){
 const page=pages[kind],body=el('[data-inspection-list="'+kind+'"]');if(!body)return;
 body.replaceChildren();const n=kind==='clubs'?5:8;
 function row(values){const tr=doc.createElement('tr');for(const value of values){const td=doc.createElement('td');td.textContent=value;td.title=value;tr.append(td)}body.append(tr)}
 if(!page.data&&page.error){const tr=doc.createElement('tr'),td=doc.createElement('td');tr.className='app-players-empty-row';td.colSpan=n;td.textContent=text(page.error);tr.append(td);body.append(tr)}
 else if(!page.data){/* Unknown membership: no result rows until verified. */}
 else if(!page.data.rows.length){const tr=doc.createElement('tr'),td=doc.createElement('td');tr.className='app-players-empty-row';td.colSpan=n;td.textContent=text(kind==='clubs'||Object.keys(page.filters).length?'noMatches':'emptyLedger');tr.append(td);body.append(tr)}
 else for(const x of page.data.rows){
  if(kind==='clubs')row([x.name,text(x.status),money(x.balanceCc),money(x.heldCc),money(x.availableCc)]);
  else {
   const kinds=v=>v==null?'—':String(v).split(',').map(text).join(', ');
   row([new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'}).format(new Date(x.occurredAt*1000))+', '+new Intl.DateTimeFormat(doc.documentElement.lang||'en',{timeStyle:'short',timeZone:'UTC'}).format(new Date(x.occurredAt*1000)),number(x.season),number(x.day),text(x.purpose),kinds(x.debit),kinds(x.credit),text(x.reversalOf?'reversal':x.reversedBy?'reversed':'unreversed'),money(x.amountCc)]);
  }
 }
 paintListControls(kind);
}
function paintListControls(kind){
 const page=pages[kind],prev=el('[data-inspection-prev="'+kind+'"]'),next=el('[data-inspection-next="'+kind+'"]'),caption=el('[data-inspection-page="'+kind+'"]');
 if(!prev||!next||!caption)return;
 const blocked=busy||!allowed||statusKey==='stale'||!page.data;
 prev.disabled=blocked||(kind==='clubs'?page.data.page<=1:page.history.length===0);
 next.disabled=blocked||(kind==='clubs'?page.data.page>=page.data.pages:!page.data.nextCursor);
 caption.textContent=!page.data?'—':kind==='clubs'?page.data.page+' / '+page.data.pages+' · '+number(page.data.total)+' '+text('matches'):String(page.history.length+1);
}
function listRequestState(kind,state,direction,checkpoint,filters=state.filters){
 const q=new URLSearchParams(filters);let history=[...state.history],cursor=state.cursor;
 if(!direction){history=[];cursor=null;}
 else if(kind==='clubs'){q.set('page',String(state.data.page+direction));}
 else if(direction>0){history.push(cursor??null);cursor=state.data.nextCursor;}
 else {cursor=history.pop()??null;}
 if(kind==='ledger'&&cursor)q.set('cursor',cursor);
 q.set('checkpoint',checkpoint);
 return {path:'/api/admin/economy/'+kind+'?'+q.toString(),history,cursor,filters:{...filters}};
}
function activeList(){const kind=el('[data-inspection-tab][aria-selected="true"]')?.dataset.inspectionTab;return ['clubs','ledger'].includes(kind)?kind:null;}
function loadActiveList(){const active=activeList();if(active&&!pages[active].data&&!busy&&allowed&&statusKey!=='stale')void loadList(active);}
function readListFilters(kind){
 const filters={};
 for(const n of all('[data-inspection-filters="'+kind+'"] [data-inspection-filter]')){
  if(!n.checkValidity()||n.type==='number'&&n.value!==''&&!/^(0|[1-9][0-9]{0,9})$/.test(n.value))throw Error('invalid_filter');
  if(n.value!=='')filters[n.dataset.inspectionFilter]=n.value;
 }
 if(filters.from&&filters.to&&filters.from>filters.to)throw Error('invalid_filter');
 return filters;
}
function paintListFilters(kind,filters){
 all('[data-inspection-filters="'+kind+'"] [data-inspection-filter]').forEach(n=>{n.value=filters[n.dataset.inspectionFilter]??'';});
 dropdowns.forEach(update=>update());
}
function applyListFilters(kind,reset=false){
 if(!allowed||busy||statusKey==='stale')return;
 if(reset)paintListFilters(kind,{});
 try{void loadList(kind,0,readListFilters(kind));}
 catch{el('[data-inspection-list-status="'+kind+'"]').textContent=text('invalidFilters');}
}
async function loadList(kind,direction=0,filters=pages[kind].filters){
 if(!allowed||busy||!summary||statusKey==='stale')return;
 const state=pages[kind];if(direction&&!state.data)return;
 const proposal=listRequestState(kind,state,direction,summary.checkpoint,filters),current=++token;
 const msg=el('[data-inspection-list-status="'+kind+'"]');busy=true;sync();msg.textContent='';
 try{
  const data=await economyRequest(proposal.path);
  if(current!==token)return;
  if(data.checkpoint!==summary.checkpoint)throw staleEconomy();
  Object.assign(state,{data,history:proposal.history,cursor:proposal.cursor,filters:proposal.filters,error:null});
  paintListFilters(kind,state.filters);
  msg.textContent='';
 }catch(e){if(current===token){
  if(e.status===401||e.status===403){allowed=false;clear();content.hidden=true;showAccess(e.status!==401,false);setStatus('denied');}
  else if(e.status===409){
   state.filters=proposal.filters;
   invalidateEconomySnapshot();
  }else{
   const key=e.status===422?'invalidFilters':'failed';
   // A failed navigation retains the previous successful page and cursor.
   // A failed filter application must not display rows from the old filter.
   if(!direction)Object.assign(state,{data:null,history:[],cursor:null,filters:proposal.filters,error:key});
   else paintListFilters(kind,state.filters);
   msg.textContent=text(key);
  }
 }}
 finally{if(current===token){busy=false;sync();renderList(kind);if(activeList()!==kind)loadActiveList();}}
}
function nextPeriodStart(start,last,direction){
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(last)||last<1||start<1||start>last)return null;
 const target=direction<0?Math.max(1,start-2):Math.min(last,start===1&&last%2===0?2:start+2);
 return target===start?null:target;
}
function periodSelection(data){return data?.rewards?.rows?.[0]?.season??null;}
function periodWindowMatches(data,target){
 if(!Number.isSafeInteger(target)||target<1)return false;
 for(const kind of ['rewards','payroll']){
  const rows=data?.[kind]?.rows;
  if(!Array.isArray(rows)||rows.length!==4||rows.some((row,i)=>row.season!==target+Math.floor(i/2)||row.day!==(i%2?56:28)))return false;
 }
 return true;
}
function paintPaydayControls(){
 const start=periodSelection(periodData),last=Math.max(1,(summary?.world?.seasonNumber??0)-1);
 for(const {prev,next,caption,message} of paydayControls.values()){
  prev.disabled=busy||!allowed||statusKey==='stale'||nextPeriodStart(start,last,-1)===null;
  next.disabled=busy||!allowed||statusKey==='stale'||nextPeriodStart(start,last,1)===null;
  caption.textContent=start?text('season')+' '+number(start)+' – '+number(start+1):'—';
  message.textContent=periodStatus&&periodStatus!=='periodsLoading'?text(periodStatus):'';
 }
 if(mode==='economy')root.dataset.inspectionPeriodLoading=String(periodLoading);
}
function invalidateEconomySnapshot(){
 for(const kind of ['clubs','ledger']){Object.assign(pages[kind],{data:null,history:[],cursor:null,error:'stale'});renderList(kind);el('[data-inspection-list-status="'+kind+'"]').textContent=text('stale');}
 periodStatus='stale';setStatus('stale');paintPaydayControls();
}
async function loadPaydayWindow(direction){
 if(!allowed||busy||!summary||statusKey==='stale')return;
 const target=nextPeriodStart(periodSelection(periodData),Math.max(1,summary.world.seasonNumber-1),direction);
 if(target===null)return;
 const current=++token;busy=true;periodLoading=true;periodStatus='periodsLoading';sync();
 try{
  const fresh=await economyRequest('/api/admin/economy/summary?view=periods&season='+target);
  if(current!==token)return;
  if(!matchingEconomySnapshots(summary,fresh)||fresh.world.generation!==summary.world.generation||fresh.world.revision!==summary.world.revision)throw staleEconomy();
  if(!periodWindowMatches(fresh,target))throw Error('invalid_period_window');
  periodData={rewards:fresh.rewards,payroll:fresh.payroll};periodStart=target===Math.max(1,summary.world.seasonNumber-1)?null:target;periodStatus='';renderPeriods();
 }catch(e){if(current===token){
  if(e.status===401||e.status===403){allowed=false;clear();content.hidden=true;showAccess(e.status!==401,false);setStatus('denied')}
  else if(e.status===409)invalidateEconomySnapshot();
  else periodStatus='periodsUnavailable';
 }}
 finally{if(current===token){busy=false;periodLoading=false;sync();loadActiveList();}}
}
function renderPeriods(){
 for(const kind of ['rewards','payroll']){
  const rows=periodData?.[kind]?.rows||[],cells=all('.inspection-rehearsal-'+kind+' tbody tr');
  for(let i=0;i<cells.length;i++){
   const row=rows[i],slot=Math.floor(i/2)+1,day=i%2?56:28;
   cells[i].cells[0].textContent=row?number(row.season):'—';
   cells[i].cells[1].textContent=row?number(row.day):'—';
   for(const node of cells[i].querySelectorAll('[data-inspection-value]')){
    const key=node.dataset.inspectionValue.slice((kind+'-'+slot+'-'+day+'-').length),value=row?.[key];
    node.textContent=value==null?'—':key==='status'?text(value):key.endsWith('Clubs')?number(value)+' / 320':money(value);
    node.title=node.textContent;
   }
  }
 }
 paintPaydayControls();
}
function renderEconomy(){
 if(!summary)return;
 const account=k=>summary.accounts.find(a=>a.kind===k),reserve=account('PLATFORM_RESERVE'),clubs=account('CLUB_TREASURY'),wallet=account('USER_WALLET'),issuance=account('ISSUANCE_CONTROL');
 world(summary.world);el('[data-inspection-policy]').textContent=text(summary.status)+' · '+text('policy')+': '+(summary.policyVersion??'—');
 setValue('circulation',money(circulatingCc(summary,clubs,wallet)));setValue('treasuries',money(clubs?.balanceCc));setValue('walletTotal',money(wallet?.balanceCc));setValue('netIssued',money(issuance?.balanceCc==null?null:-BigInt(issuance.balanceCc)));
 setValue('walletHeld',money(wallet?.heldCc));setValue('walletAvailable',money(wallet?.availableCc));
 const report=reconciliation?.report;
 setValue('stock',money(reconciliation?.status==='uninitialized'?null:report?.stockCc));
 for(const k of ['accountCount','invalidTransactions','invalidBalances','invalidHolds'])setValue(k,number(report?.[k]));
 const payday=summary.nextPayday;
 setValue('nextPayday',payday?text('season')+' '+number(payday.season)+' · '+text('day')+' '+number(payday.day)+' · '+text(payday.status):text(summary.status!=='active'||summary.domainCheckpoint===null?'unavailable':summary.world.seasonNumber===0||summary.world.phase==='closed'?'not_scheduled':'noConfirmedPayday'));
 setValue('genesisStatus',summary.genesis?text(summary.genesis.status):'—');
 setValue('plannedGenesis',money(summary.genesis?.plannedCc));setValue('issuedGenesis',money(summary.genesis?.issuedCc));
 setValue('clubCapital',money(summary.genesis?.clubCapitalCc));setValue('fundedClubs',summary.genesis?.fundedClubs==null?'—':number(summary.genesis.fundedClubs)+' / 320');
 setValue('plannedFreeReserve',money(summary.genesis?.plannedFreeReserveCc));setValue('reserveBalance',money(reserve?.balanceCc));
 setValue('reserveHeld',money(reserve?.heldCc));setValue('reserveAvailable',money(reserve?.availableCc));
 setValue('domainReconciliation',reconciliation?.domainStatus?text(reconciliation.domainStatus):'—');
 renderPeriods();
 setValue('clubCount',number(clubs?.count));setValue('walletCount',number(wallet?.count));setValue('held',money(clubs?.heldCc));setValue('available',money(clubs?.availableCc));setValue('transactions',number(summary.transactionCount));
 el('[data-inspection-reconciliation]').textContent=!reconciliation?'—':reconciliation.status==='uninitialized'?text('uninitialized'):text(reconciliation.report.ok?'integrityOK':'integrityError');
}
const tableGroups={sporting:['seasons','season_calendars','season_draws','season_day_outcomes','season_knockout_ties','season_admin_events','season_domestic_stages','season_archives','season_archive_summaries','season_match_slots','season_knockout_match_slots','season_lineup_day_outcomes','season_zero_approvals','season_two_approvals','match_lineup_result_receipts','public_match_numbers'],players:['generated_players','player_portrait_profiles','player_market_values','player_generation_drafts'],contracts:['player_signed_contracts','player_agent_mandates'],economy:['economic_accounts','economic_control','economic_transactions','economic_entries','economic_holds','economic_hold_releases']};
function renderPreview(){
 const blockers=el('[data-inspection-blockers]'),dialog=el('[data-inspection-blockers-dialog]'),button=el('[data-inspection-show-blockers]');blockers.replaceChildren();
 for(const [scope,tables] of Object.entries(tableGroups)){
  const populationOnly=preview?.scopes.length===1&&preview.scopes[0]==='players';
  const contractsOnly=preview?.scopes.length===1&&preview.scopes[0]==='contracts';
  const values=tables.map(t=>preview?.counts[t]);el('[data-inspection-count="'+scope+'"]').textContent=populationOnly&&scope==='players'?number(preview.counts.generated_players):(populationOnly||contractsOnly)&&scope==='contracts'?number(preview.counts.player_signed_contracts):preview?.scopes.includes(scope)&&values.every(v=>typeof v==='number')?number(values.reduce((sum,v)=>sum+v,0)):'—';
 }
 for(const key of preview?.blockers||[]){const li=doc.createElement('li');li.textContent=text(key);blockers.append(li)}
 button.disabled=!blockers.children.length;
 if(button.disabled&&dialog.open)dialog.close();
 if(preview)world(preview.world);
}
function clear(){for(const page of Object.values(pages)){page.data=null;page.history=[];page.cursor=null;page.error=null}if(mode==='economy'){for(const kind of ['clubs','ledger']){paintListFilters(kind,pages[kind].filters);renderList(kind);el('[data-inspection-list-status="'+kind+'"]').textContent=''}}summary=null;reconciliation=null;periodData=null;periodStatus='';periodLoading=false;preview=null;evidenceExported=false;world(null);if(mode==='economy')renderPeriods();else paintPaydayControls();all('[data-inspection-value]').forEach(n=>{n.textContent='—';n.removeAttribute('title')});if(mode==='reset')renderPreview();else{el('[data-inspection-policy]').textContent='—';el('[data-inspection-reconciliation]').textContent='—'}}
async function load(){
 const current=++token;let granted=false;busy=true;allowed=false;clear();sync();setStatus('checking');
 try{const permissions=await request('/api/account/permissions');if(current!==token)return;const p=permissions.permissions||[],base=p.includes('admin.access')&&p.includes('admin.world.read');if(!base){showAccess(false,false);content.hidden=true;setStatus('denied');return}
 const grants=await request('/api/admin/inspection/access');if(current!==token)return;
 if(grants[mode]!==true){showAccess(true,false);content.hidden=true;setStatus('denied');return}
 granted=true;showAccess(true,true);content.hidden=false;
 if(mode==='economy'){
  const fresh=await economyRequest('/api/admin/economy/summary');if(current!==token)return;
  const proof=await economyRequest('/api/admin/economy/reconciliation');if(current!==token)return;
  if(!matchingEconomySnapshots(fresh,proof))throw staleEconomy();
  summary=fresh;reconciliation=proof;
  const latest=periodSelection(fresh);
  if(!periodWindowMatches(fresh,latest))throw Error('invalid_period_window');
  periodData={rewards:fresh.rewards,payroll:fresh.payroll};
  const desired=periodGeneration===fresh.world.generation?periodStart:null;
  periodStart=null;periodGeneration=fresh.world.generation;
  if(Number.isSafeInteger(desired)&&desired>=1&&desired<=Math.max(1,fresh.world.seasonNumber-1)&&desired!==latest){
   try{
    const earlier=await economyRequest('/api/admin/economy/summary?view=periods&season='+desired);
    if(current!==token)return;
    if(!matchingEconomySnapshots(fresh,earlier)||earlier.world.generation!==fresh.world.generation||earlier.world.revision!==fresh.world.revision)throw staleEconomy();
    if(!periodWindowMatches(earlier,desired))throw Error('invalid_period_window');
    periodData={rewards:earlier.rewards,payroll:earlier.payroll};periodStart=desired;
   }catch(e){if(current!==token)return;if([401,403,409].includes(e.status))throw e;periodStatus='periodsUnavailable';}
  }
  renderEconomy();
 }
 else {await request('/api/admin/reset/options');const w=await request('/api/admin/world');if(current!==token)return;world(w.world);renderPreview()}
 allowed=true;content.hidden=false;setStatus('');
 }catch(e){if(current===token){clear();const denied=e.status===401||e.status===403;content.hidden=denied||!granted;if(denied)showAccess(e.status!==401,false);else{host.dataset.adminAccess=granted?'granted':'unavailable';host.hidden=false}setStatus(denied?'denied':e.status===409?'stale':'failed')}}
 finally{if(current===token){busy=false;sync();if(mode==='economy')loadActiveList();}}
}
async function runPreview(){if(!allowed||busy)return;const current=++token;busy=true;preview=null;evidenceExported=false;renderPreview();sync();setStatus('checking');
 try{const session=await request('/api/admin/session');const scopes=all('[data-inspection-scope]:checked').map(n=>n.value);const data=await request('/api/admin/reset/preview',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},body:JSON.stringify({scopes})});if(current!==token)return;preview=data;renderPreview();setStatus('')}
 catch(e){if(current===token){setStatus(e.status===401||e.status===403?'denied':'failed');if(e.status===401||e.status===403){allowed=false;clear();content.hidden=true;showAccess(e.status!==401,false)}}}
 finally{if(current===token){busy=false;sync()}}
}
function exportEvidence(value,name){
 const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
 const a=doc.createElement('a');a.href=url;a.download=name;doc.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function confirmPlayersReset(){
 if(!allowed||busy||preview?.executable!==true||preview.confirmation!=='RESET PLAYERS')return;
 const p=preview;
 if(window.prompt(text('playersResetPrompt')+'\n'+text('players')+': '+number(p.counts.generated_players)+' · '+text('contracts')+': '+number(p.counts.player_signed_contracts))!==p.confirmation)return;
 const current=++token;busy=true;sync();setStatus('checking');
 try{
  const session=await request('/api/admin/session');if(current!==token)return;
  const result=await request('/api/admin/players/reset',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},body:JSON.stringify({confirmation:p.confirmation})});
  if(current!==token)return;
  if(result.reset!==true)throw Error('invalid reset receipt');
  preview=null;renderPreview();setStatus('playersResetDone');window.dispatchEvent(new Event('fc:world-invalidated'));
 }catch(e){if(current===token){preview=null;renderPreview();setStatus(e.status===409?['player_reset_migration_0065_missing','player_reset_contract_schema_missing'].includes(e.code)?e.code:'player_reset_blocked':e.status===401||e.status===403?'denied':'failed');if(e.status===401||e.status===403){allowed=false;clear();content.hidden=true;showAccess(e.status!==401,false)}}}
 finally{if(current===token){busy=false;sync()}}
}
async function confirmContractsReset(){
 if(!allowed||busy||preview?.executable!==true||preview.confirmation!=='RESET CONTRACTS')return;
 const p=preview;
 if(window.prompt(text('contractsResetPrompt')+'\n'+text('contracts')+': '+number(p.counts.player_signed_contracts))!==p.confirmation)return;
 const current=++token;busy=true;sync();setStatus('checking');
 try{
  const session=await request('/api/admin/session');if(current!==token)return;
  const result=await request('/api/admin/contracts/reset',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken},body:JSON.stringify({confirmation:p.confirmation,expectedGeneration:p.world.generation,expectedRevision:p.world.revision,expiresAt:p.expiresAt,previewToken:p.previewToken})});
  if(current!==token)return;
  if(result.reset!==true||result.deletedContracts!==p.counts.player_signed_contracts)throw Error('invalid reset receipt');
  preview=null;renderPreview();setStatus('contractsResetDone');window.dispatchEvent(new Event('fc:world-invalidated'));
 }catch(e){if(current===token){preview=null;renderPreview();setStatus(e.status===409?(Object.hasOwn(resetCopy.en,e.code)?e.code:'contract_reset_blocked'):e.status===401||e.status===403?'denied':'failed');if(e.status===401||e.status===403){allowed=false;clear();content.hidden=true;showAccess(e.status!==401,false)}}}
 finally{if(current===token){busy=false;sync()}}
}
async function confirmSportingReset(){
 if(preview?.confirmation==='RESET PLAYERS')return confirmPlayersReset();
 if(preview?.confirmation==='RESET CONTRACTS')return confirmContractsReset();
 if(!allowed||busy||preview?.executable!==true||!preview.retainedEvidence)return;
 const p=preview;
 if(!evidenceExported){exportEvidence(p.retainedEvidence,'retained-before-reset-'+p.world.generation+'.json');evidenceExported=true;setStatus('saveEvidence');sync();return}
 if(window.prompt(text('resetPrompt')+'\n'+text('players')+': '+p.retainedEvidence.players.length+' · '+p.assignedLicenses+' licenses')!==p.confirmation)return;
 const current=++token;busy=true;sync();setStatus('checking');
 try{
  const session=await request('/api/admin/session');if(current!==token)return;
  const result=await request('/api/admin/world/reset',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':session.csrfToken,'Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({expectedGeneration:p.world.generation,expectedRevision:p.world.revision,confirmation:p.confirmation,expiresAt:p.expiresAt,previewToken:p.previewToken})});
  if(current!==token)return;
  const w=result.world;if(!result.operationId||w?.seasonNumber!==0||w.day!==0||w.revision!==0||w.phase!=='unstarted'||w.generation===p.world.generation)throw Error('invalid reset receipt');
  exportEvidence({sourceDigest:p.retainedEvidence.digest,...result},'sporting-reset-receipt-'+result.operationId+'.json');
  preview=null;evidenceExported=false;renderPreview();world(w);setStatus('resetDone');window.dispatchEvent(new Event('fc:world-invalidated'));
 }catch(e){if(current===token){preview=null;evidenceExported=false;renderPreview();setStatus(e.status===409?'stale':e.status===401||e.status===403?'denied':'failed');if(e.status===401||e.status===403){allowed=false;clear();content.hidden=true;showAccess(e.status!==401,false)}}}
 finally{if(current===token){busy=false;sync()}}
}
el('[data-inspection-copy="confirm"]')?.addEventListener('click',()=>void confirmSportingReset());
if(mode==='economy'){
 const mountDropdown=window.fcAdminDropdowns?.(window,'admin-economy');
 if(mountDropdown)all('select[data-inspection-filter]').forEach((select,index)=>{
  const placeholder=select.nextElementSibling;
  dropdowns.push(mountDropdown(select,select.dataset.inspectionFilter==='club',index));
  if(placeholder?.hasAttribute('data-inspection-dropdown-placeholder'))placeholder.remove();
 });
 else all('select[data-inspection-filter]').forEach(select=>{
  const placeholder=select.nextElementSibling;if(placeholder?.hasAttribute('data-inspection-dropdown-placeholder'))placeholder.remove();
  select.hidden=false;select.tabIndex=0;select.removeAttribute('aria-hidden');
 });
 for(const kind of ['clubs','ledger']){
  el('[data-inspection-apply="'+kind+'"]').addEventListener('click',()=>applyListFilters(kind));
  el('[data-inspection-clear="'+kind+'"]').addEventListener('click',()=>applyListFilters(kind,true));
 }
}
for(const kind of ['clubs','ledger']){el('[data-inspection-prev="'+kind+'"]')?.addEventListener('click',()=>void loadList(kind,-1));el('[data-inspection-next="'+kind+'"]')?.addEventListener('click',()=>void loadList(kind,1))}
// Generated controls exist before any network request; no hydration layout shift.
if(mode==='economy')for(const kind of ['rewards','payroll']){
 const bar=el('[data-inspection-period-nav="'+kind+'"]'),prev=bar.querySelector('[data-inspection-period-prev]'),next=bar.querySelector('[data-inspection-period-next]'),caption=bar.querySelector('[data-inspection-period-caption]'),message=el('[data-inspection-period-message="'+kind+'"]');
 paydayControls.set(kind,{bar,prev,next,caption,message});
 prev.addEventListener('click',()=>void loadPaydayWindow(-1));next.addEventListener('click',()=>void loadPaydayWindow(1));
}
const tabs=all('[data-inspection-tab]');function activate(tab){for(const b of tabs){const selected=b===tab;b.setAttribute('aria-selected',String(selected));b.classList.toggle('is-active',selected);b.tabIndex=selected?0:-1;doc.getElementById(b.getAttribute('aria-controls')).hidden=!selected}loadActiveList()}
tabs.forEach((b,i)=>{b.addEventListener('click',()=>activate(b));b.addEventListener('keydown',e=>{const target=e.key==='ArrowRight'?tabs[(i+1)%tabs.length]:e.key==='ArrowLeft'?tabs[(i+tabs.length-1)%tabs.length]:e.key==='Home'?tabs[0]:e.key==='End'?tabs[tabs.length-1]:null;if(target){e.preventDefault();activate(target);target.focus()}})});
all('[data-inspection-scope]').forEach(n=>n.addEventListener('change',()=>{preview=null;evidenceExported=false;renderPreview();sync()}));el('[data-inspection-preview]')?.addEventListener('click',()=>void runPreview());el('[data-inspection-refresh]').addEventListener('click',()=>void load());
el('[data-inspection-show-blockers]')?.addEventListener('click',()=>{if(allowed&&preview?.blockers.length)el('[data-inspection-blockers-dialog]').showModal()});
new MutationObserver(()=>{translate();setStatus(statusKey);if(mode==='economy'){dropdowns.forEach(update=>update());renderEconomy();for(const kind of ['clubs','ledger'])renderList(kind)}else renderPreview()}).observe(doc.documentElement,{attributes:true,attributeFilter:['lang']});
window.addEventListener('pagehide',()=>{++token;allowed=false;clear();content.hidden=true;host.hidden=true});
window.addEventListener('pageshow',e=>{if(e.persisted)void load()});
void load();
})();
