BEGIN;
INSERT INTO categories(id,name,kind) VALUES
 ('rent','Rental income','income'), ('other-income','Other income','income'),
 ('repairs','Repairs','expense'), ('supplies','Supplies','expense'),
 ('utilities','Utilities','expense'), ('insurance','Insurance','expense'),
 ('taxes','Property taxes','expense'), ('maintenance','Cleaning & maintenance','expense'),
 ('management','Management fees','expense'), ('interest','Mortgage interest','expense'),
 ('advertising','Advertising','expense'), ('other-expense','Other expenses','expense');
INSERT INTO categories(id,name,kind,parent) VALUES
 ('water','Water','expense','utilities'), ('electric','Electricity','expense','utilities'),
 ('plumbing','Plumbing','expense','repairs');
COMMIT;
