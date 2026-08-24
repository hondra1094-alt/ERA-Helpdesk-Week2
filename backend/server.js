require("dotenv").config();
const express = require("express");
const cors = require("cors");
const db = require("./db");
const {connectMongo} = require("./mongo");

const app = express();
const PORT = 3000;
app.use(cors());
app.use(express.json());

//root route 
app.get("/", (req, res) => {
    res.json({message: "ERA Tech Solutions Helpdesk API is Running"});
});

//Start Server - Waits for MongoDB before listening
async function startServer() {
    await connectMongo();
    app.listen(PORT, () => {
        console.log(`Server is running at HTTP://localhost:${PORT}`);
    });
}

startServer();