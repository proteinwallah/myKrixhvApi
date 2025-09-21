require('dotenv').config()//dotenv
const express = require('express'); //express js
const session = require('express-session');//express session

const mysql = require('mysql2');
const cors = require('cors');
const nodemailer = require('nodemailer');
const {GoogleGenAI} = require('@google/genai');
const {OpenAI} = require('openai');

const RedisStore = require('connect-redis').default;
const { createClient } = require('redis');

const app = express();




const allowedUrl = 'https://chaddraw.vercel.app';
//const allowedUrl = 'http://localhost:3000';


app.use(cors(
  {
    credentials:true,
    origin:allowedUrl,
  }
));

const redisClient = createClient({
  url: process.env.REDIS_URL ,
});


redisClient.on('error',(err) =>
{
console.log('redisCLient error:',err);
});

redisClient.connect();


app.use(express.json());

//express session a middleware for storing chathistories
app.use(session({
  store: new RedisStore({ 
    client: redisClient,
    prefix: "myapp:",
    serializer: {
      stringify: JSON.stringify,
      parse: JSON.parse
    },
    ttl: 86400 // 24 hours in seconds
  }),
  secret: process.env.NEXT_PUBLIC_APISEC,
  resave: false,
  saveUninitialized: false, // Changed to false - prevents empty sessions
  name: 'chatSession', // Custom session name
  cookie: {
    secure: process.env.NODE_ENV === 'production', // Auto-detect environment
    httpOnly: true, // Changed to true for security
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
  }
}));




//create a database connection 
const pool = mysql.createPool({
 host: `${process.env.NEXT_HOST}`, // Database host
    user: `${process.env.NEXT_USER}`,// Database username
    password:`${process.env.NEXT_PWD}`,// Database password
    database: `${process.env.NEXT_DB}`, // Name of the database
    waitForConnections: true,
  connectionLimit: 10, // Adjust based on your needs
  queueLimit: 0,
  connectTimeout: 60000, // Increase timeout for slower connections
  debug    :  true,
});


//global function for encode
const encode = (plainText, secretKey) => {
  // Step 1: XOR encrypt with the secret key
  const cipherText = plainText
    .split('')
    .map((c, i) => String.fromCharCode(c.charCodeAt(0) ^ secretKey.charCodeAt(i % secretKey.length)))
    .join('');
  
  // Step 2: Encode to base64
  const encodedCipherText = Buffer.from(cipherText).toString('base64');
  
  return encodedCipherText;
};






//api to send emails
app.post('/sendEmail',(req,res)=>
{




const {userSession,email} = req.body;


if( userSession && email === "")
{
    console.log("session is required");
}
else{

const dig1 = Math.floor((Math.random()*9)+1).toString();
const dig2 = Math.floor((Math.random()*9)+1).toString();
const dig3 = Math.floor((Math.random()*9)+1).toString();
const dig4 = Math.floor((Math.random()*9)+1).toString();

const orignalOtp = dig1+dig2+dig3+dig4;
const encodedOtp = encode(orignalOtp,`${process.env.NEXT_PUBLIC_APISEC}`);


const lvsql = `UPDATE users SET vercode = ? WHERE sessionKey = ?`;

pool.query(lvsql,[encodedOtp,userSession],(err,result)=>
{

    if(err)
    {
        console.log(err);
         return res.status(500).json({message:"Database error"});
    }
    else{
        console.log("Insertion Sucessfull",result.insertId);
    }


});

  

    // Create a test account or replace with real credentials.
const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 587,
  secure: false, // true for 465, false for other ports
  auth: {
    user: process.env.NEXT_GOOGLE_MAIL,
    pass: process.env.NEXT_GOOGLE_PASS,
  },
});

// Wrap in an async IIFE so we can use await.
(async () => {
 
 try{
    const info = await transporter.sendMail({
    from: 'ChadDraw Mails',
    to: email,
    subject: "Verification code for your ChadDraw Account.",
    text: "Use this otp in our app to verify your account", //verification Code
    html: "<div style='height:fit-content; width:100%; border-radius:30px; padding:10px 20px; background: linear-gradient(296deg,rgba(7, 36, 32, 1) 0%, rgba(50, 22, 69, 1) 50%, rgba(72, 117, 125, 1) 100%);'><b style='color:white;'>Verification Code From ChadDraw App:- <h3>Code</h3><h1 style='font-weight:bold; background:linear-gradient(307deg,rgba(58, 180, 164, 1) 0%, rgba(178, 29, 253, 1) 50%, rgba(69, 243, 252, 1) 100%); color:transparent; background-clip:text;'>" + orignalOtp +"</h1> </b></div>", // HTML body
  });
   console.log("Message sent:", info.messageId);
     return res.status(200).json({message:"Message Sent"+info.messageId});
}

catch(err)
{
    console.log(err);
    if(err.response){
        console.log("full response",err.response);
    }
}



 
})();
}
});






//sign up api
app.post('/loginApi',(req,res)=>
{

    const {email,password,sessionKey} = req.body;
    const encryptionKey = process.env.NEXT_PUBLIC_APISEC;

    if(email && password && sessionKey == '')
    {
        console.log('all feilds are required');
    }//
    else{

const encodedPass = encode(password,encryptionKey);

const logquery = `INSERT INTO users (email,password,sessionKey) VALUES (?,?,?)`;
pool.query(logquery,[email,encodedPass,sessionKey],(err,result)=>
{

if(err)
{
    console.log("error occured while inserting data",err);
    return res.status(500).json({message:"Database error"});
}
else{
    console.log('login sucessfull query inserted sucessfully',result.insertId);
}
});
    }


});


//update verification status
app.post('/updateStat',(req,res)=>
{

const {sessionKey} = req.body;
const {stat} = req.body;

if(sessionKey && stat === '')
{
console.log('status and session is required');
}
else{

let lvsql = `UPDATE users SET verStatus = ? WHERE sessionKey = ?`;
pool.query(lvsql,[stat,sessionKey],(err,data)=>
{
if(err)
{
    console.log("error occured while getting data from database");
    return res.status(500).json({message:"database error"});
}
else{
 console.log('updated record sucessfully',data);
    return res.status(200).json({message:"update sucessfull"});
}


});
}

});


//api for stepStatus update
app.post('/stepStat',(req,res)=>
{

const {sessionKey} = req.body;
const {stat} = req.body;

if(sessionKey && stat === '')
{
console.log('status and session is required');
}
else{

let lvsql = `UPDATE users SET stepStatus = ? WHERE sessionKey = ?`;
pool.query(lvsql,[stat,sessionKey],(err,data)=>
{
if(err)
{
    console.log("error occured while getting data from database");
    return res.status(500).json({message:"database error"});
}
else{
 console.log('updated record sucessfully',data);
    return res.status(200).json({message:"update sucessfull"});
}


});
}

});

//get api for account already exists
app.post('/getusers',(req,res)=>
{
const {email} = req.body;

if(email == '')
{
console.log("following feilds are required");
}
else{
//get data from database
let query = `SELECT email,password,sessionKey,verStatus,stepStatus FROM users WHERE email = ?`;
pool.query(query,[email],(err,data)=>
{

if(err)
{
    console.log("error occured while getting data from database");
    return res.status(500).json({message:"database error"});
}

else{
   if(data.length === 0) {
                    console.log("no records found");
                    return res.status(200).json({message:"no-records"});
                } 
                else {
                    console.log("sucess");
                    return res.json(data);
                }
}

});
}

});
//get user detail from sessionKey
app.post('/getDetail',(req,res)=>
{
const {sessionKey} = req.body;
if(sessionKey === "")
{
    console.log("session Key is required");
}
else{
    const query = `SELECT vercode FROM users WHERE sessionKey = ?`;
    pool.query(query,[sessionKey],(err,data)=>
    {
        if(err)
{
    console.log("error occured while getting data from database");
    return res.status(500).json({message:"database error"});
}

else{
   if(data.length === 0) {
                    console.log("no records found");
                    return res.status(200).json({message:"no-records"});
                } 
                else {
                    console.log("sucess");
                    return res.json(data);
                }
}
    });
}
});


//get user email from sessionKey
app.post('/getEmail',(req,res)=>
{
const {sessionKey} = req.body;
if(sessionKey === "")
{
    console.log("session Key is required");
}
else{
    const query = `SELECT email FROM users WHERE sessionKey = ?`;
    pool.query(query,[sessionKey],(err,data)=>
    {
        if(err)
{
    console.log("error occured while getting data from database");
    return res.status(500).json({message:"database error"});
}

else{
   if(data.length === 0) {
                    console.log("no records found");
                    return res.status(200).json({message:"no-records"});
                } 
                else {
                    console.log("sucess");
                    return res.json(data);
                }
}
    });
}
});

app.use((req, res, next) => {
  // Force session creation on first access
  if (!req.session.initialized) {
    req.session.initialized = true;
    req.session.chatHistories = {
      gemini: [],
     // gpt: [],
      shared: []
    };
  }
  next();
});

app.get('/callModel',async (req,res)=>
{



const {model,prompt}= req.query;



if(model && prompt === '')
{
    console.log('unable to call model');
}



  
//gemini ai
else if(model === 'gemini')
{



async function main() {


  try{
//specifically desgined for openAi/OpenRouter apis
req.session.chatHistories.shared.push(
  
      {
        "role": "user",
        "content": prompt,
      }
  
);  

//specifically desgined for gemini model
 req.session.chatHistories.gemini.push(
   {
      role: 'user',
      parts: [
        {
          text: prompt,
        },
      ],
    }
 );

  const ai = new GoogleGenAI({
    apiKey: process.env.NEXT_PUBLIC_GEM_KEY,
  });

  const config = {
     systemInstruction: "Your name is billu your best task is to provide precise to the point straight forward info if asked and coding and generating precise data tables and to do what user says.",
    generationConfig: {
     // thinkingBudget:128,
       temperature: 0.5,
         maxOutputTokens: 2000,
         
    },
   // tools,
  };



  const model = 'gemini-2.5-flash-lite';
  const contents = [
  ...req.session.chatHistories.gemini
  ];
  

  const response = await ai.models.generateContentStream({
    model,
    config,
    contents,

  });
  //let fileIndex = 0;
  let fullResponse = '';
  for await (const chunk of response) {

    fullResponse += chunk.text;
  
  }


//specifically desgined for openAi/OpenRouter apis
req.session.chatHistories.shared.push(
  
      {
        "role": "assistant",
        "content": fullResponse,
      }
  
);



req.session.chatHistories.gemini.push( {
      role: 'model',
      parts: [
        {
          text: fullResponse,
        },
      ],
    });


   console.log(req.session.history);
  
      return res.json({output:fullResponse});
}
catch(err)
{
  console.log(err);
}

}



return await main();



}


else if(model === 'gpt')
{

const openai = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: `${process.env.NEXT_PUBLIC_ROUTERAI_KEY}`,
  defaultHeaders: {
    "HTTP-Referer": "<YOUR_SITE_URL>", // Optional. Site URL for rankings on openrouter.ai.
    "X-Title": "<YOUR_SITE_NAME>", // Optional. Site title for rankings on openrouter.ai.
  },
});
async function main() {
 try{ 
  //gpt history
req.session.chatHistories.shared.push(
    {
 role:'user',
content:prompt,
    }
 );

 //shared Histories
//req.session.chatHistories.shared.push(
//  {
//role:'user',
//content:prompt,
//  }
//)
 
 //gemini models history maintained

req.session.chatHistories.gemini.push( {
      role: 'user',
      parts: [
        {
          text: prompt,
        },
      ],
    });


  const completion = await openai.chat.completions.create({
    model: "openai/gpt-oss-20b:free",
      max_output_tokens: 2000,
    messages: [
        { role: "system", content: "Your name is billu your best task is to provide precise to the point straight forward info if asked and coding and generating precise data tables and to do what user says." },
{role:"user",content:prompt},
        

...req.session.chatHistories.shared,//shared history
    ],
    
  });

//gemini models history maintained

req.session.chatHistories.gemini.push( {
      role: 'model',
      parts: [
        {
          text: completion.choices[0].message.content,
        },
      ],
    });


 req.session.chatHistories.shared.push(
    {
      role:'assistant',
content:completion.choices[0].message.content
   }
  );

  console.log(completion.choices[0].message.content);
//console.log("gpt's own history",req.session.chatHistories.gpt);



  return res.json({output:completion.choices[0].message.content});
}
catch(err)
{
  console.log("something Went Wrong",err);
}
}

return await main();
}
//qwen
else if(model === 'qwen')
{
const openai = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: `${process.env.NEXT_PUBLIC_ROUTERAI_KEY}`,
  defaultHeaders: {
    "HTTP-Referer": "<YOUR_SITE_URL>", // Optional. Site URL for rankings on openrouter.ai.
    "X-Title": "<YOUR_SITE_NAME>", // Optional. Site title for rankings on openrouter.ai.
  },
});
async function main() {
 try{ 
  //gpt history
req.session.chatHistories.shared.push(
    {
 role:'user',
content:prompt,
    }
 );


 
 //gemini models history maintained

req.session.chatHistories.gemini.push( {
      role: 'user',
      parts: [
        {
          text: prompt,
        },
      ],
    });


  const completion = await openai.chat.completions.create({
    model: "qwen/qwen3-30b-a3b:free",
      max_output_tokens: 2000,
    messages: [
        { role: "system", content: "Your name is billu your best task is to provide precise to the point straight forward info if asked and coding and generating precise data tables and to do what user says." },
{role:"user",content:prompt},
        

...req.session.chatHistories.shared,//shared history
    ],
    
  });

//gemini models history maintained

req.session.chatHistories.gemini.push( {
      role: 'model',
      parts: [
        {
          text: completion.choices[0].message.content,
        },
      ],
    });


 req.session.chatHistories.shared.push(
    {
      role:'assistant',
content:completion.choices[0].message.content
   }
  );

  console.log(completion.choices[0].message.content);




  return res.json({output:completion.choices[0].message.content});
}
catch(err)
{
  console.log("something Went Wrong",err);
}
}

return await main();
}
//deepseek
else if(model === 'deepseek')
{
const openai = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: `${process.env.NEXT_PUBLIC_ROUTERAI_KEY}`,
  defaultHeaders: {
    "HTTP-Referer": "<YOUR_SITE_URL>", // Optional. Site URL for rankings on openrouter.ai.
    "X-Title": "<YOUR_SITE_NAME>", // Optional. Site title for rankings on openrouter.ai.
  },
});
async function main() {
 try{ 
  //gpt history
req.session.chatHistories.shared.push(
    {
 role:'user',
content:prompt,
    }
 );

 
 //gemini models history maintained

req.session.chatHistories.gemini.push( {
      role: 'user',
      parts: [
        {
          text: prompt,
        },
      ],
    });


  const completion = await openai.chat.completions.create({
    model: "deepseek/deepseek-chat-v3.1:free",
      max_output_tokens: 2000,
    messages: [
        { role: "system", content: "Your name is billu your best task is to provide precise to the point straight forward info if asked and coding and generating precise data tables and to do what user says." },
{role:"user",content:prompt},
        

...req.session.chatHistories.shared,//shared history
    ],
    
  });

//gemini models history maintained

req.session.chatHistories.gemini.push( {
      role: 'model',
      parts: [
        {
          text: completion.choices[0].message.content,
        },
      ],
    });


 req.session.chatHistories.shared.push(
    {
      role:'assistant',
content:completion.choices[0].message.content
   }
  );

  console.log(completion.choices[0].message.content);




  return res.json({output:completion.choices[0].message.content});
}
catch(err)
{
  console.log("something Went Wrong",err);
}
}

return await main();
}
//meta
else if(model === 'meta')
{
const openai = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: `${process.env.NEXT_PUBLIC_ROUTERAI_KEY}`,
  defaultHeaders: {
    "HTTP-Referer": "<YOUR_SITE_URL>", // Optional. Site URL for rankings on openrouter.ai.
    "X-Title": "<YOUR_SITE_NAME>", // Optional. Site title for rankings on openrouter.ai.
  },
});
async function main() {
 try{ 
  //gpt history
req.session.chatHistories.shared.push(
    {
 role:'user',
content:prompt,
    }
 );
 //gemini models history maintained

req.session.chatHistories.gemini.push( {
      role: 'user',
      parts: [
        {
          text: prompt,
        },
      ],
    });


  const completion = await openai.chat.completions.create({
    model: "meta-llama/llama-3.1-405b-instruct:free",
      max_output_tokens: 2000,
    messages: [
        { role: "system", content: "Your name is billu your best task is to provide precise to the point straight forward info if asked and coding and generating precise data tables and to do what user says." },
{role:"user",content:prompt},
        

...req.session.chatHistories.shared,//shared history
    ],
    
  });

//gemini models history maintained

req.session.chatHistories.gemini.push( {
      role: 'model',
      parts: [
        {
          text: completion.choices[0].message.content,
        },
      ],
    });


 req.session.chatHistories.shared.push(
    {
      role:'assistant',
content:completion.choices[0].message.content
   }
  );

  console.log(completion.choices[0].message.content);




  return res.json({output:completion.choices[0].message.content});
}
catch(err)
{
  console.log("something Went Wrong",err);
}
}

return await main();
}

//grok
else if(model === 'grok')
{
const openai = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: `${process.env.NEXT_PUBLIC_ROUTERAI_KEY}`,
  defaultHeaders: {
    "HTTP-Referer": "<YOUR_SITE_URL>", // Optional. Site URL for rankings on openrouter.ai.
    "X-Title": "<YOUR_SITE_NAME>", // Optional. Site title for rankings on openrouter.ai.
  },
});
async function main() {
 try{ 
  //gpt history
req.session.chatHistories.shared.push(
    {
 role:'user',
content:prompt,
    }
 );


 //gemini models history maintained

req.session.chatHistories.gemini.push( {
      role: 'user',
      parts: [
        {
          text: prompt,
        },
      ],
    });


  const completion = await openai.chat.completions.create({
    model: "x-ai/grok-4-fast:free",
      max_output_tokens: 2000,
    messages: [
        { role: "system", content: "Your name is billu your best task is to provide precise to the point straight forward info if asked and coding and generating precise data tables and to do what user says." },
{role:"user",content:prompt},
        

...req.session.chatHistories.shared,//shared history
    ],
    
  });

//gemini models history maintained

req.session.chatHistories.gemini.push( {
      role: 'model',
      parts: [
        {
          text: completion.choices[0].message.content,
        },
      ],
    });


 req.session.chatHistories.shared.push(
    {
      role:'assistant',
content:completion.choices[0].message.content
   }
  );

  console.log(completion.choices[0].message.content);




  return res.json({output:completion.choices[0].message.content});
}
catch(err)
{
  console.log("something Went Wrong",err);
}
}

return await main();
}

else{
    return res.json('invalid model');
}


});




if (process.env.NODE_ENV !== 'production') {
  const PORT = process.env.PORT || 4000;
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

// Export for Vercel serverless functions
module.exports = app;
