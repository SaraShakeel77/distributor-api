
const express = require("express");

const app = express();

const PORT = 5001;

app.use(express.json());

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Mock ERP Server is running",
  });
});




const products = [
  {
    MATNR: "1000234",
    MAKTX: "Orange Juice 1L",
    MATKL: "BEV",
    NETPR: "3.50",
  },
  {
    MATNR: "1000235",
    MAKTX: "Apple Juice 1L",
    MATKL: "BEV",
    NETPR: "4.00",
  },
  {
    MATNR: "1000236",
    MAKTX: "Mango Juice 1L",
    MATKL: "BEV",
    NETPR: "4.50",
  },

  // Intentionally invalid record
  {
    MATNR: "1000237",
    MAKTX: "Invalid Juice",
    MATKL: "BEV",
    NETPR: "abc",
  },
];



app.get("/external/products", async(req, res) => {
  if (req.query.fail === "500") {
    return res.status(500).json({
      success: false,
      message: "ERP server error",
    });
  }
   if (req.query.delay === "10000") {
    await new Promise((resolve) => setTimeout(resolve, 10000));
  }

  res.json({
    success: true,
    data: products,
  });
});



app.get("/external/inventory", async(req, res) => {
  if (req.query.fail === "500") {
    return res.status(500).json({
      success: false,
      message: "ERP server error",
    });
  }

 if (req.query.delay === "10000") {
    await new Promise((resolve) => setTimeout(resolve, 10000));
  }

  res.json({
    success: true,
    data: inventory,
  });
});



const inventory = [
  {
    MATNR: "1000234",
    WERKS: "KARACHI",
    LABST: 100,
  },
  {
    MATNR: "1000234",
    WERKS: "LAHORE",
    LABST: 80,
  },
  {
    MATNR: "1000235",
    WERKS: "KARACHI",
    LABST: 50,
  },
  {
    MATNR: "1000236",
    WERKS: "LAHORE",
    LABST: 200,
  },
];

app.listen(PORT, () => {
  console.log(`Mock ERP server running on port ${PORT}`);
});
