-- Roles
create table if not exists roles (
  id serial primary key,
  name varchar(50) unique not null
);

-- App users (login)
create table if not exists app_users (
  id serial primary key,
  username varchar(100) unique not null,
  password_hash varchar(255) not null,
  role_id int not null references roles(id),
  is_active boolean not null default true,
  created_at timestamp not null default now()
);

-- Clients
create table if not exists clients (
  id serial primary key,
  last_name varchar(100) not null,
  first_name varchar(100) not null,
  middle_name varchar(100),
  birth_date date,
  phone varchar(20),
  email varchar(100),
  passport_series varchar(10),
  passport_number varchar(20),
  created_at timestamp not null default now()
);

-- Accounts
create table if not exists accounts (
  id serial primary key,
  client_id int not null references clients(id) on delete cascade,
  account_number varchar(34) unique not null,
  currency char(3) not null default 'RUB',
  balance numeric(18,2) not null default 0,
  status varchar(20) not null default 'ACTIVE',
  account_type varchar(20) not null default 'CURRENT',
  opened_at timestamp not null default now(),
  closed_at timestamp
);

-- Credit products
create table if not exists credit_products (
  id serial primary key,
  name varchar(150) not null,
  min_amount numeric(18,2) not null,
  max_amount numeric(18,2) not null,
  annual_rate numeric(5,2) not null,
  min_term_months int not null,
  max_term_months int not null,
  is_active boolean not null default true
);

-- Loans
create table if not exists loans (
  id serial primary key,
  client_id int not null references clients(id),
  product_id int not null references credit_products(id),
  principal numeric(18,2) not null,
  annual_rate numeric(5,2) not null,
  term_months int not null,
  issued_at date not null,
  status varchar(20) not null default 'ACTIVE',
  outstanding_principal numeric(18,2) not null,
  linked_account_id int references accounts(id)
);

-- Loan schedule (optional)
create table if not exists loan_payments_schedule (
  id serial primary key,
  loan_id int not null references loans(id) on delete cascade,
  due_date date not null,
  planned_amount numeric(18,2) not null,
  paid_amount numeric(18,2) not null default 0,
  paid_at timestamp,
  status varchar(20) not null default 'PLANNED'
);

-- Operations
create table if not exists operations (
  id bigserial primary key,
  operation_type varchar(30) not null,
  from_account_id int references accounts(id),
  to_account_id int references accounts(id),
  amount numeric(18,2) not null check (amount > 0),
  status varchar(20) not null default 'POSTED',
  created_at timestamp not null default now(),
  created_by int references app_users(id),
  description varchar(300)
);

-- Audit log
create table if not exists audit_log (
  id bigserial primary key,
  event_time timestamp not null default now(),
  user_id int references app_users(id),
  action varchar(50) not null,
  entity varchar(50),
  entity_id varchar(50),
  details text
);
