-- Independent witness DB: never apply to Support D1 or gameplay D1.
-- No seed, epoch rotation, or automatic reactivation.
CREATE TABLE support_recovery_guard (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 environment TEXT NOT NULL CHECK(environment IN ('preview','production')),
 epoch TEXT NOT NULL CHECK(length(epoch)=64 AND epoch NOT GLOB '*[^0-9a-f]*'),
 state TEXT NOT NULL CHECK(state IN ('ACTIVE','FENCED'))
);
