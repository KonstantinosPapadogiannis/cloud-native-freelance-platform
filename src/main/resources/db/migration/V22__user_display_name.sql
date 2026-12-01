-- Optional name an account is shown with. Freelancers keep using the name of their public profile.
ALTER TABLE users ADD COLUMN display_name VARCHAR(80);
