import streamlit as st
import pandas as pd
import sqlite3
import matplotlib.pyplot as plt

# Load data
conn = sqlite3.connect("sf6_data.db")
df = pd.read_sql("SELECT * FROM moves;", conn)
conn.close()

# Clean startup column
df["startup_clean"] = (
    df["startup"]
    .astype(str)
    .replace({"＞": ">", "—": None, "－": None, "-": None})
    .str.extract(r"(\d+)")
    .astype(float)
)

st.title("SF6 Frame Data Dashboard")

# Sidebar filters
min_startup, max_startup = int(df["startup_clean"].min()), int(
    df["startup_clean"].max()
)
startup_range = st.slider(
    "Startup frame range", min_startup, max_startup, (min_startup, max_startup)
)

filtered = df[
    (df["startup_clean"] >= startup_range[0])
    & (df["startup_clean"] <= startup_range[1])
]

st.write(
    f"Showing {len(filtered)} moves between {startup_range[0]} and {startup_range[1]} frames"
)
st.dataframe(filtered, use_container_width=True)

# Plot histogram
fig, ax = plt.subplots()
filtered["startup_clean"].dropna().hist(bins=30, ax=ax)
ax.set_title("Startup Frame Distribution")
ax.set_xlabel("Frames")
ax.set_ylabel("Move count")
st.pyplot(fig)
