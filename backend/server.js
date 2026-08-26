require("dotenv").config();
const express=require("express");
const cors=require("cors");
const db=require("./db");
const {connectMongo, getMongo}=require("./mongo");

const app=express();
const PORT=3000;
app.use(cors());
app.use(express.json());

// root route
app.get("/", (req, res) => {
    res.json({Message: "ERA Tech Solutions Helpdesk API is Running"});
});

// ---------------------------------MYSQL routes----------------------------------------------

//  GET /departments
app.get("/departments", (req, res) =>{
    const sql = "SELECT * FROM departments";
    db.query(sql,(error, results) => {
        if(error){
            console.error("Error Getting Departments:", error);
            return res.status(500).json({error:"Failed to GetDepartments"});
        }
        res.json(results);
    });
});

// GET /users - Returns all users(password excluded)
app.get("/users", (req, res) => {
    const sql = "SELECT id, first_name, last_name, email, role, department_id FROM users";
    db.query(sql, (error, results) => {
        if(error){
            console.error("Error Getting Users:", error);
            return res.status(500).json({error:"Failed to Get Users"});
        }
        res.json(results);
    });
});

// GET /tickets
app.get("/tickets", (req, res) => {
    const sql = "SELECT * FROM tickets";
    db.query(sql,(error, results) => {
        if(error){
            console.error("Error Getting Tickets:", error);
            return res.status(500).json({error:"Failed to Get Tickets"});
        }
        res.json(results);
    });
});

// GET /tickets/open - returns only open tickets
app.get("/tickets/open", (req, res) => {
    const sql = "SELECT * FROM tickets WHERE STATUS = 'open'";
    db.query(sql,(error, results) => {
        if(error){
            console.error("Error Getting Open Tickets:", error);
            return res.status(500).json({error:"Failed to Get Open Tickets"});
        }
        res.json(results);
    });
});

// GET /ticket/:id - Returns a single ticket by ID number
app.get("/tickets/:id", (req, res) => {
    const ticketID = req.params.id;
    const sql = "SELECT * FROM tickets WHERE id = ?";
    db.query(sql, [ticketID], (error, results) => {
        if(error){
            console.error("Error Getting Ticket:", error);
            return res.status(500).json({error:"Failed to Get Ticket"});
        }
        if(results.length === 0){
            return res.status(404).json({error: "Ticket Not Found"});
        }
        res.json(results[0]);
    });
});

// POST/users - creates a new user
app.post("/users", (req, res) => {
    const{first_name, last_name, email, password, role, department_id} = req.body

    // Check required fields
    if(!first_name || !last_name || !email || !password){
        return res.status(400).json({error: "First Name, Last Name, Email, and Password are Required"});
    }

    // Password rule #1: Minimum 8 Characters
    if(password.length <8){
        return res.status(400).json({error: "Password must be at least 8 characters long"});
    }

    // Password rule #2: At least one special character
    const specialChar = /[!@#$%]/;
    if(!specialChar.test(password)){
        return res.status(400).json({error: "Password must include at least one special character: !@#$%"});
    }
    const sql = "INSERT INTO users(first_name, last_name, email, password, role, department_id) VALUES(?, ?, ?, ?, ?, ?)";
    const userRole = role || "employee";
    const deptId = department_id || null;

    db.query(sql,[first_name, last_name, email, password, userRole, deptId], (error, results) => {
        if(error) {
            console.error("Error Creating User:", error);
            return res.status(500).json({error: "Failed to Create User"});
        }
        res.status(201).json({message: "User Created Successfully", userId: results.insertId});
    });
});

// POST/tickets
app.post("/tickets", async (req, res) => {
    const {title, description, priority, status, submitted_by, assigned_to, department_id} = req.body;

    // Validate required fields
    if(!title || !submitted_by) {
        return res.status(400).json({error: "Title and Submitted By are Required"});
    }
    const ticketPriority = priority || "medium";
    const ticketStatus = status || "open";
    const assignedTo = assigned_to || null;
    const deptId = department_id || null;
    const sql = "INSERT INTO tickets(title, description, priority, status, submitted_by, assigned_to, department_id) VALUES(?, ?, ?, ?, ?, ?, ?)";

    db.query(sql,[title, description, ticketPriority, ticketStatus, submitted_by, assignedTo, deptId], async(error, results) => {
        if(error){
            console.error("Error Creating Ticket:", error);
            return res.status(500).json({error:"Failed to Create Ticket"});
        }
        const newTicketId = results.insertId;

        // Automatically log this action to MongoDB
        try{
            const mongoDb = getMongo();
            await mongoDb.collection("activity_logs").insertOne({
                action: "ticket_created",
                user_id: submitted_by,
                ticket_id: newTicketId,
                details: `ticket_created: ${title}`,
                timestamp: new Date()
            });
        } catch(mongoError){
            console.error("Failed to Log Activity:", mongoError);
            // Do not fail the request if logging fails
        }
        res.status(201).json({message: "Ticket Created Successfully", ticketId: newTicketId});
    });
});

// POST/login - validates cridentials and returns user info with role
app.post("/login", async (req, res) => {
    const {email, password} = req.body;
    
    // Validate required fields
    if(!email || !password) {
        return res.status(400).json({error: "Email and Password are Required."});
    }
    // Lookup user by email
    const sql = "SELECT * FROM users WHERE email = ?";
    db.query(sql, [email], async (error, results) => {
        if(error){
            console.error("Login Query Error:", error);
            return res.status(500).json({error: "Something Went Wrong"});
        }
        // Check if user exists
        if(results.length === 0){
            return res.status(401).json({error: "Invalid Email or Password"});
        }
        const user = results[0];
        // Check Password
        if(user.password !== password){
            return res.status(401).json({error: "Invalid Email or Password"});
        }
        // Automatically log the login action to MongoDB
        try{
            const mongoDb = getMongo();
            await mongoDb.collection("activity_logs").insertOne({
                action: "user_login",
                user_id: user.id,
                ticket_id: null,
                details: `${user.first_name} ${user.last_name} logged in as ${user.role}`,
                timestamp: new Date()
            });
        } catch(mongoError){
            console.error("Failed to Log Log-in Activity:", mongoError);
            // Do not fail the login if logging fails
        }
        // Return user info including role
        res.status(200).json({
            message: "Login Successful",
            first_name: user.first_name,
            last_name: user.last_name,
            role: user.role,
            user_id: user.id
        });
    });
}); 

// POST/ticket-notes
app.post("/ticket-notes", async (req, res) => {
    const {ticket_id, note, added_by} = req.body;
    if(!ticket_id || !note || !added_by) {
        return res.status(400).json({error: "Ticket ID, Note, and Added By are Required"});
    }
    try{
        const mongoDb = getMongo();
        const results = await mongoDb.collection("ticket_notes").insertOne({
            ticket_id: parseInt(ticket_id),
            note: note,
            added_by: added_by,
            created_at: new Date()
        });
        res.status(201).json({message: "Note Added Successfully", noteId: results.insertedId});
    } catch (error){
        console.error("Error Adding Notes:", error);
        res.status(500).json({error: "Failed to Add Note"});
    }
});

// POST/activity-logs - manually creates an activity log in MongoDB
app.post("/activity-logs", async (req, res) => {
    const {action, user_id, ticket_id, details} = req.body;
    if(!action || !details) {
        return res.status(400).json({error: "Action and Details are Required"});
    }
    try{
        const mongoDb = getMongo();
        const result = await mongoDb.collection("activity_logs").insertOne({
            action: action,
            user_id: user_id || null,
            ticket_id: ticket_id || null,
            details: details,
            timestamp: new Date()
        });
        res.status(201).json({message: "Activity Log Created", logId: result.insertedId});
    } catch(error){
        console.error("Error Creating Activity Log:", error);
        res.status(500).json({error: "Failed to Create Activity Log"});
    }
});

//  --------------------- MongoDB Routes ----------------------------

// GET /ticket-notes - Returns all ticket notes from MongoDB
app.get("/ticket-notes", async (req, res) => {
    try {
        const mongoDb = getMongo();
        const notes = await mongoDb.collection("ticket_notes").find({}).toArray();
        res.json(notes);
    } catch (error){
        console.error("Error Getting Ticket Notes:", error);
        res.status(500).json({error:"Failed to Get Ticket Notes"});
    }
});

// GET /ticket-notes/:ticketId - Returns ticket notes from specific ticket
app.get("/ticket-notes/:ticketId", async (req, res) => {
    try {
        const ticketId = parseInt(req.params.ticketId);
        const mongoDb = getMongo();
        const notes = await mongoDb.collection("ticket_notes").find({ticket_id: ticketId}).toArray();
        res.json(notes);
    } catch (error) {
        console.error("Error Getting Notes for Ticket:", error);
        res.status(500).json({error:"Failed to Get Ticket Notes"});
    }
});

// Get /activity-logs - returns all activity logs from MongoDB
app.get("/activity-logs", async (req, res) => {
    try {
        const mongoDb = getMongo();
        const logs = await mongoDb.collection("activity_logs").find({}).sort({ timestamp: -1}).toArray();
        res.json(logs);
    } catch(error){
        console.error("Error Getting Activity Logs:", error);
        res.status(500).json({error:"Failed to Get Activity Logs"});
    }
});

// Start Server - Waits for MongoDB before listening
async function startServer(){
    await connectMongo();
    app.listen(PORT,() => {
        console.log(`Server Running at HTTP://localhost:${PORT}`);
    });
}

startServer();