"""Create an admin account or promote an existing one.

    python -m app.scripts.create_admin admin@example.com "StrongPassword123"
"""
import sys

from sqlalchemy import select

from app.core.security import hash_password
from app.db.session import SessionLocal, init_db
from app.models import User


def main() -> None:
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    email = sys.argv[1].lower().strip()
    password = sys.argv[2] if len(sys.argv) > 2 else None
    init_db()
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email))
        if user:
            user.role = "admin"
            print(f"Promoted {email} to admin.")
        else:
            if not password or len(password) < 8:
                print("New account: give a password of at least 8 characters.")
                sys.exit(1)
            db.add(User(email=email, password_hash=hash_password(password), display_name="Administrator", role="admin"))
            print(f"Created admin account {email}.")
        db.commit()


if __name__ == "__main__":
    main()
