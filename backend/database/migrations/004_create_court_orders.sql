CREATE TABLE court_orders(id SERIAL PRIMARY KEY, case_id INT NOT NULL REFERENCES cases(id) ON DELETE CASCADE, order_date DATE, order_type TEXT, order_url TEXT, source TEXT DEFAULT 'manual');
