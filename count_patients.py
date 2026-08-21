"""
Quick script to count patients in MongoDB.
Run with: python count_patients.py
"""
from app.config.database import get_sync_db, ping

def count_patients():
    if not ping():
        print("ERROR: Cannot connect to MongoDB")
        return None
    
    db = get_sync_db()
    count = db.patients.count_documents({})
    print(count)
    return count

if __name__ == "__main__":
    count_patients()
