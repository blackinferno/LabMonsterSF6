import sqlite3
import json
import csv


def query_database(db_path, action_ids, output_format="csv"):
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()

    # Construct the SQL query to find hitboxes for the given action IDs
    query = """
    SELECT ActionID, StartFrame, EndFrame, HitboxNumber
    FROM Hitbox
    WHERE ActionID IN ({})
    """.format(
        ",".join(["?"] * len(action_ids))
    )

    # Execute the query with the action IDs as parameters
    cursor.execute(query, action_ids)
    results = cursor.fetchall()

    conn.close()

    if output_format == "json":
        # Convert results to JSON
        column_names = ["ActionID", "StartFrame", "EndFrame", "HitboxNumber"]
        json_results = [dict(zip(column_names, row)) for row in results]
        return json.dumps(json_results, indent=4)
    else:  # Default to CSV
        # Convert results to CSV
        csv_output = ""
        if results:
            column_names = ["ActionID", "StartFrame", "EndFrame", "HitboxNumber"]
            csv_output += ",".join(column_names) + "\n"
            for row in results:
                csv_output += ",".join(map(str, row)) + "\n"
        return csv_output


def get_table_schema(db_path, table_name):
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()

    cursor.execute("PRAGMA table_info({})".format(table_name))
    schema = cursor.fetchall()

    conn.close()
    return schema


def get_table_names(db_path):
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()

    cursor.execute("SELECT name FROM sqlite_master WHERE type='table'")
    tables = cursor.fetchall()

    conn.close()
    return [table[0] for table in tables]


if __name__ == "__main__":
    db_path_moveset = (
        "d:\\Users\\Edit\\Documents\\SF6_Lab\\tools\\moveset\\sf6_moveset.db"
    )
    db_path_mmdk = (
        "d:\\Users\\Edit\\Documents\\SF6_Lab\\tools\\moveset\\sf6_mmdk_extracted.db"
    )
    action_ids = (1223, 1224, 1225)
    output_format = "csv"  # Change to "json" for JSON output

    # Get table names from both databases
    tables_moveset = get_table_names(db_path_moveset)
    tables_mmdk = get_table_names(db_path_mmdk)

    if "Hitbox" not in tables_moveset:
        print("Error: Hitbox table not found in sf6_moveset.db.  Exiting.")
        exit()

    print("Tables in sf6_moveset.db:", tables_moveset)
    print("Tables in sf6_mmdk_extracted.db:", tables_mmdk)

    # Get and print schema for potentially relevant tables
    relevant_tables = [
        "ActionCommand",
        "ActionCondition",
        "ActionSetting",
        "Animation",
        "Character",
        "Effect",
        "Fsm",
        "Hitbox",
        "Hurtbox",
        "MoveLabel",
        "Node",
        "Property",
    ]

    print("\nSchema for tables in sf6_moveset.db:")
    for table in tables_moveset:
        if table in relevant_tables:
            schema = get_table_schema(db_path_moveset, table)
            print("\nTable: {}".format(table))
            for column in schema:
                print(column)

    print("\nSchema for tables in sf6_mmdk_extracted.db:")
    for table in tables_mmdk:
        if table in relevant_tables:
            schema = get_table_schema(db_path_mmdk, table)
            print("\nTable: {}".format(table))
            for column in schema:
                print(column)

    # Query and print results from both databases
    print("\nResults from sf6_moveset.db:")
    results_moveset = query_database(db_path_moveset, action_ids, output_format)
    print(results_moveset)

    print("\nResults from sf6_mmdk_extracted.db:")
    results_mmdk = query_database(db_path_mmdk, action_ids, output_format)
    print(results_mmdk)
