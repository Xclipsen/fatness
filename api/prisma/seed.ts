import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";

const prisma = new PrismaClient();
const standardPlanId = "00000000-0000-4000-8000-000000000001";
const openFoodFactsBaseUrl = "https://world.openfoodfacts.org";

const foodSeeds = [
  ["00000000-0000-4000-9000-000000000001", "Reis gekocht", 130, 2.7, 28, 0.3, 0.4],
  ["00000000-0000-4000-9000-000000000002", "Nudeln gekocht", 158, 5.8, 30.9, 0.9, 1.8],
  ["00000000-0000-4000-9000-000000000003", "Kartoffeln gekocht", 87, 1.9, 20, 0.1, 1.8],
  ["00000000-0000-4000-9000-000000000004", "Haferflocken", 372, 13.5, 58.7, 7, 10],
  ["00000000-0000-4000-9000-000000000005", "Haehnchenbrust", 110, 23, 0, 1.5, 0],
  ["00000000-0000-4000-9000-000000000006", "Rinderhack 5 Prozent", 137, 21, 0, 5, 0],
  ["00000000-0000-4000-9000-000000000007", "Ei", 155, 13, 1.1, 11, 0],
  ["00000000-0000-4000-9000-000000000008", "Magerquark", 67, 12, 4, 0.2, 0],
  ["00000000-0000-4000-9000-000000000009", "Skyr Natur", 63, 11, 4, 0.2, 0],
  ["00000000-0000-4000-9000-000000000010", "Banane", 89, 1.1, 22.8, 0.3, 2.6],
  ["00000000-0000-4000-9000-000000000011", "Apfel", 52, 0.3, 14, 0.2, 2.4],
  ["00000000-0000-4000-9000-000000000012", "Brokkoli", 34, 2.8, 6.6, 0.4, 2.6],
  ["00000000-0000-4000-9000-000000000013", "Olivenoel", 884, 0, 0, 100, 0],
  ["00000000-0000-4000-9000-000000000014", "Mandelmilch ungesüßt", 13, 0.4, 0, 1.1, 0.3],
  ["00000000-0000-4000-9000-000000000015", "Hafermilch", 46, 1, 6.7, 1.5, 0.8],
  ["00000000-0000-4000-9000-000000000016", "Milch 1,5 Prozent", 47, 3.4, 4.9, 1.5, 0],
  ["00000000-0000-4000-9000-000000000017", "Griechischer Joghurt", 133, 6, 4, 10, 0],
  ["00000000-0000-4000-9000-000000000018", "Erdnussbutter", 588, 25, 20, 50, 6],
  ["00000000-0000-4000-9000-000000000019", "Vollkornbrot", 214, 8.4, 37, 3.3, 6],
  ["00000000-0000-4000-9000-000000000020", "More Nutrition Chunky Flavour", 325, 3.4, 42, 8.2, 37],
  ["00000000-0000-4000-9000-000000000021", "More Nutrition Protein Iced Coffee", 386, 66, 11, 7.5, 1.4],
  ["00000000-0000-4000-9000-000000000022", "More Nutrition Protein Iced Matcha Latte", 375, 66, 13, 5.1, 7.4],
  ["00000000-0000-4000-9000-000000000023", "More Nutrition Protein Iced Chai Latte", 383, 64, 17, 5.9, 4.6],
  ["00000000-0000-4000-9000-000000000024", "More Nutrition More Clear Protein", 344, 81, 3.5, 0, 0],
  ["00000000-0000-4000-9000-000000000025", "More Nutrition More Protein Milkshake Style", 377, 74, 8.5, 4.1, 0],
  ["00000000-0000-4000-9000-000000000026", "More Nutrition Protein Porridge", 347, 50, 26, 3.5, 6.9],
  ["00000000-0000-4000-9000-000000000027", "More Nutrition Protein Griesspudding", 337, 56, 23, 1.3, 3.1],
  ["00000000-0000-4000-9000-000000000028", "More Nutrition Protein Milchreis", 354, 40, 43, 1.4, 3],
  ["00000000-0000-4000-9000-000000000029", "More Nutrition Protein Tortilla Chips", 415, 29, 43, 12, 9.4],
  ["00000000-0000-4000-9000-000000000030", "More Nutrition Protein Wafer Bar", 493, 27, 26, 31, 8.5],
  ["00000000-0000-4000-9000-000000000031", "More Nutrition Protein Bar", 367, 31, 32, 15, 10],
  ["00000000-0000-4000-9000-000000000032", "More Nutrition Protein Satisbites", 364, 29, 40, 14, 4.9],
  ["00000000-0000-4000-9000-000000000033", "More Nutrition Saucen und Back Protein", 362, 70, 8.2, 4.4, 4],
  ["00000000-0000-4000-9000-000000000034", "ESN Designer Whey Vanilla Milk", 372, 78, 6.7, 3.7, 0],
  ["00000000-0000-4000-9000-000000000035", "ESN Designer Whey Chocolate Fudge", 371, 75, 6.4, 4.4, 0],
  ["00000000-0000-4000-9000-000000000036", "ESN Isoclear Whey Isolate Peach Iced Tea", 344, 84, 1.7, 0, 0],
  ["00000000-0000-4000-9000-000000000037", "Ehrmann High Protein Pudding Schoko", 76, 10, 5.5, 1.5, 0],
  ["00000000-0000-4000-9000-000000000038", "Ehrmann High Protein Pudding Haselnuss", 80, 10, 6, 1.8, 0],
  ["00000000-0000-4000-9000-000000000039", "Ehrmann High Protein Drink Vanilla Style", 54, 8, 5.3, 0.1, 0],
  ["00000000-0000-4000-9000-000000000040", "Ehrmann High Protein Drink Chocolate", 56, 8, 5.4, 0.3, 0],
  ["00000000-0000-4000-9000-000000000041", "Ehrmann High Protein Creatine Bar White Choc Strawberry", 351, 34, 38, 13, 0],
  ["00000000-0000-4000-9000-000000000042", "Barebells Protein Bar Peanut Caramel", 394, 29, 29, 20, 11],
  ["00000000-0000-4000-9000-000000000043", "Barebells Protein Bar Cookies and Cream", 353, 36, 31, 12, 5],
  ["00000000-0000-4000-9000-000000000044", "Barebells Milkshake Vanilla", 58, 7.3, 3.8, 1.4, 0],
  ["00000000-0000-4000-9000-000000000045", "Barebells Milkshake Chocolate", 57, 7.3, 3.6, 1.3, 0],
  ["00000000-0000-4000-9000-000000000046", "Barebells Casein Strawberry Sundae", 353, 78, 7.2, 1.2, 0],
  ["00000000-0000-4000-9000-000000000047", "MyProtein Impact Whey Protein", 412, 82, 4, 7.5, 0],
  ["00000000-0000-4000-9000-000000000048", "REWE Beste Wahl High Protein Pudding Schoko", 76, 10, 5.1, 1.5, 0],
  ["00000000-0000-4000-9000-000000000049", "REWE Beste Wahl High Protein Pudding Vanille", 74, 10, 5.1, 1.5, 0],
  ["00000000-0000-4000-9000-000000000050", "REWE Beste Wahl High Protein Pudding Haselnuss", 76, 10, 5.5, 1.5, 0.2],
  ["00000000-0000-4000-9000-000000000051", "Milbona High Protein Pudding Chocolate", 76, 10, 5.2, 1.5, 0],
  ["00000000-0000-4000-9000-000000000052", "Arla Skyr Natur", 61, 10, 4, 0.2, 0],
  ["00000000-0000-4000-9000-000000000053", "Arla Skyr Der Cremige Natur", 102, 9.6, 3.9, 5, 0],
  ["00000000-0000-4000-9000-000000000054", "Exquisa Koerniger Frischkaese Fitline 0,8 Prozent", 65, 13, 1, 0.8, 0],
  ["00000000-0000-4000-9000-000000000055", "Exquisa Fitline Wenig Fett", 70, 12.5, 4.4, 0.3, 0],
  ["00000000-0000-4000-9000-000000000056", "REWE Beste Wahl Thunfisch-Filets in eigenem Saft", 104, 23, 0, 1.3, 0],
  ["00000000-0000-4000-9000-000000000057", "Saupiquet Thunfisch-Filet im eigenen Saft", 107, 25, 0, 0.8, 0],
  ["00000000-0000-4000-9000-000000000058", "REWE Bio Kichererbsen", 120, 6.5, 14, 2.7, 7],
  ["00000000-0000-4000-9000-000000000059", "REWE Beste Wahl Kidney-Bohnen", 109, 8.3, 14, 0.6, 7.3],
  ["00000000-0000-4000-9000-000000000060", "REWE Bio Zarte Haferflocken", 364, 13, 58.5, 6.6, 9.4],
  ["00000000-0000-4000-9000-000000000061", "REWE Bio Haferflocken", 372, 13.5, 58.7, 7, 10],
  ["00000000-0000-4000-9000-000000000062", "REWE Beste Wahl High Protein Wraps", 308, 18, 38, 7.9, 6.2],
  ["00000000-0000-4000-9000-000000000063", "Mestemacher High Protein Eiweissbrot Klassisch", 262, 21, 11.3, 12.5, 10.1],
  ["00000000-0000-4000-9000-000000000064", "Mestemacher High Protein Eiweissbrot mit Karotten", 239, 21.9, 13.5, 8.1, 8.8],
  ["00000000-0000-4000-9000-000000000065", "Harry Eiweissbrot", 244, 23, 14, 9.4, 5.5],
  ["00000000-0000-4000-9000-000000000066", "Ehrmann High Protein Creatine Pudding White Choc", 76, 8.7, 5.5, 2.1, 0],
  ["00000000-0000-4000-9000-000000000067", "Ehrmann High Protein Drink Strawberry Style", 55, 8, 5.5, 0.1, 0],
  ["00000000-0000-4000-9000-000000000068", "Ehrmann High Protein Drink Banana", 55, 8, 5.6, 0.1, 0],
  ["00000000-0000-4000-9000-000000000069", "Ehrmann High Protein Drink Caffe Latte", 54, 8, 5.3, 0.1, 0],
  ["00000000-0000-4000-9000-000000000070", "Barebells Milkshake Cookies and Cream", 59, 7.3, 3.8, 1.5, 0],
  ["00000000-0000-4000-9000-000000000071", "Barebells Milkshake Strawberry", 58, 7.3, 3.8, 1.4, 0],
  ["00000000-0000-4000-9000-000000000072", "Barebells Milkshake Banana", 59, 7.3, 3.7, 1.5, 0],
  ["00000000-0000-4000-9000-000000000073", "Foodspring Whey Protein Vanille", 377, 81, 5.1, 4.3, 0],
  ["00000000-0000-4000-9000-000000000074", "Foodspring Whey Protein Coconut", 376, 76, 5.5, 5.4, 0],
  ["00000000-0000-4000-9000-000000000075", "MyProtein Impact Whey Protein Vanille", 411, 80, 6.2, 7.3, 0],
  ["00000000-0000-4000-9000-000000000076", "Alpro Mandeldrink Ohne Zucker", 13, 0.4, 0, 1.1, 0.3],
  ["00000000-0000-4000-9000-000000000077", "Wasser", 0, 0, 0, 0, 0],
  ["00000000-0000-4000-9000-000000000078", "Weizenmehl Type 405", 348, 10, 72, 1, 3.2],
  ["00000000-0000-4000-9000-000000000079", "Dinkelmehl Type 630", 349, 12, 70, 1.4, 3.7],
  ["00000000-0000-4000-9000-000000000080", "Vollkornmehl", 340, 12, 60, 2.2, 11],
  ["00000000-0000-4000-9000-000000000081", "Speisestaerke", 351, 0.3, 86, 0.1, 1],
  ["00000000-0000-4000-9000-000000000082", "Backpulver", 175, 0.1, 28, 0, 0.2],
  ["00000000-0000-4000-9000-000000000083", "Hefe frisch", 105, 8.4, 8.5, 1.9, 6.9],
  ["00000000-0000-4000-9000-000000000084", "Zucker", 400, 0, 100, 0, 0],
  ["00000000-0000-4000-9000-000000000085", "Honig", 304, 0.3, 82, 0, 0.2],
  ["00000000-0000-4000-9000-000000000086", "Ahornsirup", 260, 0, 67, 0, 0],
  ["00000000-0000-4000-9000-000000000087", "Salz", 0, 0, 0, 0, 0],
  ["00000000-0000-4000-9000-000000000088", "Pfeffer schwarz", 251, 10, 64, 3.3, 25],
  ["00000000-0000-4000-9000-000000000089", "Zimt", 247, 4, 81, 1.2, 53],
  ["00000000-0000-4000-9000-000000000090", "Kakaopulver ungesuesst", 228, 20, 58, 14, 37],
  ["00000000-0000-4000-9000-000000000091", "Rapsöl", 884, 0, 0, 100, 0],
  ["00000000-0000-4000-9000-000000000092", "Sonnenblumenöl", 884, 0, 0, 100, 0],
  ["00000000-0000-4000-9000-000000000093", "Butter", 717, 0.9, 0.1, 81, 0],
  ["00000000-0000-4000-9000-000000000094", "Reis roh", 360, 7, 78, 0.6, 1.3],
  ["00000000-0000-4000-9000-000000000095", "Basmati Reis roh", 351, 8, 77, 0.8, 1.4],
  ["00000000-0000-4000-9000-000000000096", "Vollkornreis roh", 352, 7.5, 72, 2.7, 3.5],
  ["00000000-0000-4000-9000-000000000097", "Nudeln roh", 350, 12, 72, 1.5, 3],
  ["00000000-0000-4000-9000-000000000098", "Vollkornnudeln roh", 348, 13, 64, 2.5, 8],
  ["00000000-0000-4000-9000-000000000099", "Couscous roh", 376, 13, 77, 0.6, 5],
  ["00000000-0000-4000-9000-000000000100", "Bulgur roh", 342, 12, 76, 1.3, 12],
  ["00000000-0000-4000-9000-000000000101", "Quinoa roh", 368, 14, 64, 6, 7],
  ["00000000-0000-4000-9000-000000000102", "Linsen rot trocken", 352, 24, 52, 1.5, 11],
  ["00000000-0000-4000-9000-000000000103", "Linsen gekocht", 116, 9, 20, 0.4, 8],
  ["00000000-0000-4000-9000-000000000104", "Kichererbsen gekocht", 164, 8.9, 27, 2.6, 7.6],
  ["00000000-0000-4000-9000-000000000105", "Kidneybohnen gekocht", 127, 8.7, 22.8, 0.5, 6.4],
  ["00000000-0000-4000-9000-000000000106", "Schwarze Bohnen gekocht", 132, 8.9, 23.7, 0.5, 8.7],
  ["00000000-0000-4000-9000-000000000107", "Erbsen gruen", 81, 5.4, 14, 0.4, 5.1],
  ["00000000-0000-4000-9000-000000000108", "Edamame", 121, 11.9, 8.9, 5.2, 5.2],
  ["00000000-0000-4000-9000-000000000109", "Tofu natur", 144, 15.7, 1.9, 8.7, 1],
  ["00000000-0000-4000-9000-000000000110", "Tempeh", 193, 20.3, 7.6, 10.8, 1.4],
  ["00000000-0000-4000-9000-000000000111", "Kartoffeln roh", 77, 2, 17, 0.1, 2.2],
  ["00000000-0000-4000-9000-000000000112", "Suesskartoffel", 86, 1.6, 20, 0.1, 3],
  ["00000000-0000-4000-9000-000000000113", "Karotte", 41, 0.9, 10, 0.2, 2.8],
  ["00000000-0000-4000-9000-000000000114", "Zwiebel", 40, 1.1, 9.3, 0.1, 1.7],
  ["00000000-0000-4000-9000-000000000115", "Knoblauch", 149, 6.4, 33, 0.5, 2.1],
  ["00000000-0000-4000-9000-000000000116", "Tomate", 18, 0.9, 3.9, 0.2, 1.2],
  ["00000000-0000-4000-9000-000000000117", "Gurke", 15, 0.7, 3.6, 0.1, 0.5],
  ["00000000-0000-4000-9000-000000000118", "Paprika rot", 31, 1, 6, 0.3, 2.1],
  ["00000000-0000-4000-9000-000000000119", "Zucchini", 17, 1.2, 3.1, 0.3, 1],
  ["00000000-0000-4000-9000-000000000120", "Aubergine", 25, 1, 5.9, 0.2, 3],
  ["00000000-0000-4000-9000-000000000121", "Champignons", 22, 3.1, 3.3, 0.3, 1],
  ["00000000-0000-4000-9000-000000000122", "Spinat", 23, 2.9, 3.6, 0.4, 2.2],
  ["00000000-0000-4000-9000-000000000123", "Blumenkohl", 25, 1.9, 5, 0.3, 2],
  ["00000000-0000-4000-9000-000000000124", "Rosenkohl", 43, 3.4, 9, 0.3, 3.8],
  ["00000000-0000-4000-9000-000000000125", "Weisskohl", 25, 1.3, 5.8, 0.1, 2.5],
  ["00000000-0000-4000-9000-000000000126", "Rotkohl", 31, 1.4, 7.4, 0.2, 2.1],
  ["00000000-0000-4000-9000-000000000127", "Salat", 15, 1.4, 2.9, 0.2, 1.3],
  ["00000000-0000-4000-9000-000000000128", "Avocado", 160, 2, 8.5, 14.7, 6.7],
  ["00000000-0000-4000-9000-000000000129", "Zitrone", 29, 1.1, 9.3, 0.3, 2.8],
  ["00000000-0000-4000-9000-000000000130", "Orange", 47, 0.9, 12, 0.1, 2.4],
  ["00000000-0000-4000-9000-000000000131", "Birne", 57, 0.4, 15, 0.1, 3.1],
  ["00000000-0000-4000-9000-000000000132", "Kiwi", 61, 1.1, 15, 0.5, 3],
  ["00000000-0000-4000-9000-000000000133", "Erdbeeren", 32, 0.7, 7.7, 0.3, 2],
  ["00000000-0000-4000-9000-000000000134", "Heidelbeeren", 57, 0.7, 14.5, 0.3, 2.4],
  ["00000000-0000-4000-9000-000000000135", "Himbeeren", 52, 1.2, 12, 0.7, 6.5],
  ["00000000-0000-4000-9000-000000000136", "Mango", 60, 0.8, 15, 0.4, 1.6],
  ["00000000-0000-4000-9000-000000000137", "Ananas", 50, 0.5, 13, 0.1, 1.4],
  ["00000000-0000-4000-9000-000000000138", "Weintrauben", 69, 0.7, 18, 0.2, 0.9],
  ["00000000-0000-4000-9000-000000000139", "Datteln", 282, 2.5, 75, 0.4, 8],
  ["00000000-0000-4000-9000-000000000140", "Rosinen", 299, 3.1, 79, 0.5, 3.7],
  ["00000000-0000-4000-9000-000000000141", "Haehnchenbrust roh", 120, 22.5, 0, 2.6, 0],
  ["00000000-0000-4000-9000-000000000142", "Putenbrust roh", 111, 24, 0, 1.2, 0],
  ["00000000-0000-4000-9000-000000000143", "Rinderhack 10 Prozent", 176, 20, 0, 10, 0],
  ["00000000-0000-4000-9000-000000000144", "Rindersteak mager", 131, 21.5, 0, 4.5, 0],
  ["00000000-0000-4000-9000-000000000145", "Schweinefilet", 120, 22, 0, 3, 0],
  ["00000000-0000-4000-9000-000000000146", "Lachs roh", 208, 20, 0, 13, 0],
  ["00000000-0000-4000-9000-000000000147", "Kabeljau roh", 82, 18, 0, 0.7, 0],
  ["00000000-0000-4000-9000-000000000148", "Thunfisch roh", 132, 28, 0, 1.3, 0],
  ["00000000-0000-4000-9000-000000000149", "Garnelen", 99, 24, 0.2, 0.3, 0],
  ["00000000-0000-4000-9000-000000000150", "Eiweiss", 52, 10.9, 0.7, 0.2, 0],
  ["00000000-0000-4000-9000-000000000151", "Eigelb", 322, 15.9, 3.6, 26.5, 0],
  ["00000000-0000-4000-9000-000000000152", "Milch 3,5 Prozent", 64, 3.3, 4.8, 3.5, 0],
  ["00000000-0000-4000-9000-000000000153", "Joghurt natur 1,5 Prozent", 47, 3.5, 4.7, 1.5, 0],
  ["00000000-0000-4000-9000-000000000154", "Joghurt natur 3,5 Prozent", 61, 3.5, 4.7, 3.5, 0],
  ["00000000-0000-4000-9000-000000000155", "Sahne", 292, 2.4, 3.2, 30, 0],
  ["00000000-0000-4000-9000-000000000156", "Schmand", 240, 2.4, 3.4, 24, 0],
  ["00000000-0000-4000-9000-000000000157", "Frischkaese natur", 253, 6, 3.5, 24, 0],
  ["00000000-0000-4000-9000-000000000158", "Mozzarella", 280, 18, 2, 22, 0],
  ["00000000-0000-4000-9000-000000000159", "Feta", 265, 14, 4, 21, 0],
  ["00000000-0000-4000-9000-000000000160", "Gouda", 356, 25, 2.2, 27, 0],
  ["00000000-0000-4000-9000-000000000161", "Parmesan", 431, 38, 4.1, 29, 0],
  ["00000000-0000-4000-9000-000000000162", "Mandeln", 579, 21, 22, 50, 12.5],
  ["00000000-0000-4000-9000-000000000163", "Walnuesse", 654, 15, 14, 65, 6.7],
  ["00000000-0000-4000-9000-000000000164", "Cashews", 553, 18, 30, 44, 3.3],
  ["00000000-0000-4000-9000-000000000165", "Haselnuesse", 628, 15, 17, 61, 9.7],
  ["00000000-0000-4000-9000-000000000166", "Sonnenblumenkerne", 584, 21, 20, 51, 8.6],
  ["00000000-0000-4000-9000-000000000167", "Kuerbiskerne", 559, 30, 11, 49, 6],
  ["00000000-0000-4000-9000-000000000168", "Chiasamen", 486, 17, 42, 31, 34],
  ["00000000-0000-4000-9000-000000000169", "Leinsamen", 534, 18, 29, 42, 27],
  ["00000000-0000-4000-9000-000000000170", "Sesam", 573, 18, 23, 50, 12],
  ["00000000-0000-4000-9000-000000000171", "Tomatenmark", 82, 4.3, 19, 0.5, 4.1],
  ["00000000-0000-4000-9000-000000000172", "Passierte Tomaten", 30, 1.5, 5, 0.2, 1.4],
  ["00000000-0000-4000-9000-000000000173", "Gemuesebruehe", 5, 0.5, 0.5, 0.1, 0],
  ["00000000-0000-4000-9000-000000000174", "Essig", 18, 0, 0.9, 0, 0],
  ["00000000-0000-4000-9000-000000000175", "Sojasauce", 53, 8, 4.9, 0.6, 0.8],
  ["00000000-0000-4000-9000-000000000176", "Senf", 66, 4.4, 5.8, 3.4, 4],
  ["00000000-0000-4000-9000-000000000177", "Basilikum frisch", 23, 3.2, 2.7, 0.6, 1.6],
  ["00000000-0000-4000-9000-000000000178", "Petersilie frisch", 36, 3, 6.3, 0.8, 3.3],
  ["00000000-0000-4000-9000-000000000179", "Ingwer", 80, 1.8, 18, 0.8, 2],
  ["00000000-0000-4000-9000-000000000180", "Kokosmilch", 197, 2, 3, 21, 2.2]
] as const;

const openFoodFactsSearchTerms = [
  "high protein pudding",
  "protein pudding",
  "high protein drink",
  "protein drink",
  "protein shake",
  "protein bar",
  "protein riegel",
  "protein yogurt",
  "protein joghurt",
  "protein quark",
  "protein pudding schoko",
  "protein pudding vanille",
  "protein dessert",
  "protein mousse",
  "protein milchreis",
  "protein griesspudding",
  "protein kaffee",
  "protein coffee",
  "protein cappuccino",
  "protein latte",
  "protein milkshake",
  "eiweiss shake",
  "eiweiss pudding",
  "eiweiss riegel",
  "eiweissbrot",
  "eiweiss brot",
  "skyr natur",
  "skyr vanille",
  "skyr beeren",
  "skyr drink",
  "skyr protein",
  "griechischer joghurt",
  "joghurt high protein",
  "magerquark",
  "speisequark magerstufe",
  "koerniger frischkaese",
  "huettenkaese",
  "cottage cheese",
  "frischkaese light",
  "quark creme protein",
  "thunfisch eigenem saft",
  "thunfisch in wasser",
  "thunfisch salzwasser",
  "thunfisch snack",
  "lachs filets",
  "raeucherlachs",
  "garnelen",
  "surimi",
  "haehnchenbrust aufschnitt",
  "pute aufschnitt",
  "haehnchenbrustfilet",
  "putenbrustfilet",
  "hähnchen innenfilet",
  "haehnchen innenfilet",
  "hähnchen geschnetzeltes",
  "puten hack",
  "rinderhack light",
  "rinderhack 5%",
  "harzer kaese",
  "feta light",
  "mozzarella light",
  "hüttenkäse",
  "light mozzarella",
  "käse light",
  "kaese light",
  "tofu natur",
  "raeuchertofu",
  "tofu geräuchert",
  "tofu protein",
  "tempeh",
  "seitan",
  "vegan protein",
  "veganer proteinriegel",
  "vegan protein bar",
  "vegane proteinquelle",
  "soja granulat",
  "soja schnitzel",
  "edamame",
  "sojabohnen",
  "kidneybohnen",
  "kichererbsen",
  "linsen",
  "rote linsen",
  "beluga linsen",
  "berg linsen",
  "linsen gekocht",
  "bohnen",
  "weisse bohnen",
  "schwarze bohnen",
  "baked beans",
  "mais",
  "erbsen",
  "grüne erbsen",
  "gruene erbsen",
  "haferflocken",
  "porridge",
  "protein muesli",
  "protein müsli",
  "muesli protein",
  "granola protein",
  "protein cereal",
  "low carb brot",
  "eiweissbrot",
  "vollkornbrot",
  "roggenvollkornbrot",
  "dinkelbrot",
  "toast protein",
  "protein wraps",
  "wraps protein",
  "low carb wraps",
  "vollkorn wraps",
  "reis gekocht",
  "basmati reis",
  "vollkornreis",
  "jasmin reis",
  "reis express",
  "quinoa",
  "bulgur",
  "couscous",
  "nudeln protein",
  "protein pasta",
  "linsen pasta",
  "kichererbsen pasta",
  "erbsen pasta",
  "vollkorn nudeln",
  "kartoffeln",
  "suesskartoffeln",
  "gnocchi protein",
  "brokkoli",
  "spinat",
  "gemuesemix",
  "gemüsepfanne",
  "kaisergemüse",
  "blumenkohl",
  "rosenkohl",
  "zucchini",
  "paprika",
  "champignons",
  "salat mix",
  "beeren tk",
  "heidelbeeren",
  "himbeeren",
  "erdbeeren",
  "beeren mix",
  "banane",
  "apfel",
  "orange",
  "birne",
  "kiwi",
  "erdnussbutter",
  "mandelmus",
  "cashewmus",
  "nussmus",
  "mandeln",
  "walnuesse",
  "cashews",
  "chia samen",
  "leinsamen",
  "flohsamenschalen",
  "protein chips",
  "lentil chips",
  "linsen chips",
  "kichererbsen chips",
  "reiswaffeln",
  "mais waffeln",
  "protein waffeln",
  "protein ice cream",
  "kalorienarm sauce",
  "light sauce",
  "zero sauce",
  "no sugar added sauce",
  "whey protein",
  "clear whey",
  "casein protein",
  "isolate protein",
  "iso whey",
  "designer whey",
  "impact whey",
  "foodsprint whey",
  "foodspring whey",
  "esn isoclear",
  "esn designer whey",
  "barebells protein",
  "ehrmann high protein",
  "milbona high protein",
  "rewe high protein",
  "aldi protein",
  "dm sportness protein",
  "rossmann protein",
  "creatine gummies",
  "protein porridge",
  "overnight oats",
  "granola protein",
  "meal replacement",
  "trinkmahlzeit protein",
  "yfood",
  "huel",
  "saturo",
  "this is food",
  "protein pancake",
  "pancake mix protein",
  "protein cookie",
  "protein brownie",
  "protein donut",
  "protein muffin"
] as const;

type OpenFoodFactsProduct = {
  code?: string;
  product_name?: string;
  brands?: string;
  nutriments?: Record<string, unknown>;
};

function toSeedNumber(value: unknown) {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value.replace(",", ".")) : Number.NaN;
  return Number.isFinite(number) ? Math.max(0, Math.round(number * 100) / 100) : null;
}

function seedUuidFromBarcode(barcode: string) {
  const bytes = createHash("sha1").update(`open-food-facts:${barcode}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function cleanFoodName(product: OpenFoodFactsProduct) {
  const name = product.product_name?.trim();
  if (!name) return null;
  const brand = product.brands?.split(",")[0]?.trim();
  const fullName = brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name;
  return fullName
    .replace(/\b\d+[,.]?\d*\s*€.*$/i, "")
    .replace(/\b\d+[,.]?\d*\s*eur.*$/i, "")
    .replace(/\b\d+\s*x\s*\d+\s*g\b/gi, "")
    .replace(/\b\d+\s*(g|kg|ml|l)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

function mapOpenFoodFactsProduct(product: OpenFoodFactsProduct) {
  const barcode = product.code?.trim();
  const name = cleanFoodName(product);
  const nutriments = product.nutriments ?? {};
  const caloriesPer100g = toSeedNumber(nutriments["energy-kcal_100g"] ?? nutriments["energy-kcal"]);
  const proteinPer100g = toSeedNumber(nutriments.proteins_100g ?? nutriments.proteins);
  const carbsPer100g = toSeedNumber(nutriments.carbohydrates_100g ?? nutriments.carbohydrates);
  const fatPer100g = toSeedNumber(nutriments.fat_100g ?? nutriments.fat);
  const fiberPer100g = toSeedNumber(nutriments.fiber_100g ?? nutriments.fiber);
  const sugarPer100g = toSeedNumber(nutriments.sugars_100g ?? nutriments.sugars);
  const saltPer100g = toSeedNumber(nutriments.salt_100g ?? nutriments.salt);

  if (!barcode || !/^\d{6,20}$/.test(barcode) || !name) return null;
  if (caloriesPer100g === null || proteinPer100g === null || carbsPer100g === null || fatPer100g === null) return null;
  if (caloriesPer100g > 950 || proteinPer100g > 100 || carbsPer100g > 100 || fatPer100g > 100) return null;

  return {
    id: seedUuidFromBarcode(barcode),
    name,
    brand: product.brands?.split(",")[0]?.trim().slice(0, 120) || null,
    barcode,
    caloriesPer100g,
    proteinPer100g,
    carbsPer100g,
    fatPer100g,
    fiberPer100g,
    sugarPer100g,
    saltPer100g
  };
}

async function fetchOpenFoodFactsSeedProducts() {
  const products = new Map<string, NonNullable<ReturnType<typeof mapOpenFoodFactsProduct>>>();
  for (const term of openFoodFactsSearchTerms) {
    const params = new URLSearchParams({
      search_terms: term,
      search_simple: "1",
      action: "process",
      json: "1",
      page_size: "40",
      fields: "code,product_name,brands,nutriments"
    });
    const url = `${openFoodFactsBaseUrl}/cgi/search.pl?${params.toString()}`;
    try {
      const response = await fetch(url, { headers: { "User-Agent": "FatnessTestingSeeder/1.0" } });
      if (!response.ok) continue;
      const body = await response.json() as { products?: OpenFoodFactsProduct[] };
      for (const product of body.products ?? []) {
        const mapped = mapOpenFoodFactsProduct(product);
        if (mapped && !products.has(mapped.barcode)) products.set(mapped.barcode, mapped);
        if (products.size >= 1500) return [...products.values()];
      }
    } catch {
      continue;
    }
  }
  return [...products.values()];
}

const plan = [
  {
    weekday: "monday",
    title: "Push A",
    focus: "Brust-Fokus",
    sortOrder: 1,
    exercises: [
      ["Brustpresse", 1, 10, "leicht", 3, 6, 10, "heavy"],
      ["Schulterpresse", 1, 8, "leicht", 2, 6, 10, "heavy"],
      ["Pec Deck / Butterfly", 1, 12, "leicht", 2, 10, 15, "isolation"],
      ["Seitheben Maschine", 1, 15, "leicht", 3, 12, 20, "isolation"],
      ["Trizepsdrücken am Kabel", 1, 12, "leicht", 2, 10, 15, "isolation"]
    ]
  },
  {
    weekday: "tuesday",
    title: "Pull A",
    focus: "Rückendichte",
    sortOrder: 2,
    exercises: [
      ["Ruderzug Maschine", 1, 10, "leicht", 3, 6, 10, "heavy"],
      ["Latzug Maschine", 1, 8, "leicht", 2, 8, 12, "medium"],
      ["Reverse Pec Deck / hintere Schulter am Kabel", 1, 15, "leicht", 3, 12, 20, "isolation"],
      ["Bizepscurl Maschine", 1, 12, "leicht", 3, 8, 12, "isolation"]
    ]
  },
  {
    weekday: "wednesday",
    title: "Beine A",
    focus: "Quadrizeps-Fokus",
    sortOrder: 3,
    exercises: [
      ["Kniebeuge mit Langhantel", 1, 10, "sehr leicht", 3, 5, 8, "heavy"],
      ["Beinstrecker Maschine", 1, 12, "leicht", 3, 10, 15, "isolation"],
      ["Beinbeuger liegend", 1, 12, "leicht", 2, 8, 12, "isolation"],
      ["Wadenpresse stehend", 1, 15, "leicht", 3, 10, 20, "isolation"],
      ["Bauchpresse liegend", 1, 15, "leicht", 2, 10, 20, "isolation"]
    ]
  },
  {
    weekday: "thursday",
    title: "Push B",
    focus: "Schulter-/Trizeps-Fokus",
    sortOrder: 4,
    exercises: [
      ["Schulterpresse", 1, 10, "leicht", 3, 6, 10, "heavy"],
      ["Dip Maschine mit Unterstützung", 1, 8, "leicht", 3, 8, 12, "medium"],
      ["Brustpresse", 1, 10, "leicht", 2, 8, 12, "medium"],
      ["Pec Deck / Butterfly", 1, 12, "leicht", 2, 10, 15, "isolation"],
      ["Seitheben Maschine", 1, 15, "leicht", 3, 12, 20, "isolation"],
      ["Trizepsdrücken am Kabel", 1, 12, "leicht", 2, 10, 15, "isolation"]
    ]
  },
  {
    weekday: "friday",
    title: "Pull B",
    focus: "Lat-/Breiten-Fokus",
    sortOrder: 5,
    exercises: [
      ["Latzug Maschine", 1, 10, "leicht", 3, 8, 12, "medium"],
      ["Ruderzug Maschine", 1, 8, "leicht", 2, 8, 12, "medium"],
      ["Reverse Pec Deck / hintere Schulter am Kabel", 1, 15, "leicht", 3, 12, 20, "isolation"],
      ["45-Grad Rückenstrecker", 1, 12, "leicht", 2, 10, 15, "medium"],
      ["Bizepscurl Maschine", 1, 12, "leicht", 3, 8, 12, "isolation"]
    ]
  },
  {
    weekday: "saturday",
    title: "Beine B",
    focus: "Beinbeuger-/Gluteus-Fokus",
    sortOrder: 6,
    exercises: [
      ["Beinbeuger liegend", 1, 12, "leicht", 3, 8, 12, "isolation"],
      ["Kniebeuge mit Langhantel", 1, 10, "sehr leicht", 2, 6, 10, "heavy"],
      ["Beinstrecker Maschine", 1, 12, "leicht", 2, 10, 15, "isolation"],
      ["Adduktorenmaschine", 1, 15, "leicht", 2, 12, 20, "isolation"],
      ["Wadenpresse stehend", 1, 15, "leicht", 3, 10, 20, "isolation"],
      ["Bauchpresse liegend", 1, 15, "leicht", 2, 10, 20, "isolation"]
    ]
  }
] as const;

async function main() {
  const templatePlan = await prisma.trainingPlan.upsert({
    where: { id: standardPlanId },
    update: {
      name: "Standard PPL",
      description: "Nicht löschbarer Standard-Trainingsplan",
      isTemplate: true,
      deletedAt: null
    },
    create: {
      id: standardPlanId,
      name: "Standard PPL",
      description: "Nicht löschbarer Standard-Trainingsplan",
      isTemplate: true
    }
  });

  for (const day of plan) {
    const existing = await prisma.trainingDay.findFirst({
      where: { trainingPlanId: templatePlan.id, weekday: day.weekday }
    });

    const trainingDay = existing
      ? await prisma.trainingDay.update({
          where: { id: existing.id },
          data: {
            title: day.title,
            focus: day.focus,
            sortOrder: day.sortOrder
          }
        })
      : await prisma.trainingDay.create({
          data: {
            trainingPlanId: templatePlan.id,
            weekday: day.weekday,
            title: day.title,
            focus: day.focus,
            sortOrder: day.sortOrder
          }
        });

    await prisma.exercise.deleteMany({ where: { trainingDayId: trainingDay.id } });

    for (const [index, exercise] of day.exercises.entries()) {
      const [name, warmupSets, warmupReps, warmupIntensity, workingSets, repMin, repMax, category] = exercise;
      await prisma.exercise.create({
        data: {
          trainingDayId: trainingDay.id,
          name,
          warmupSets,
          warmupReps,
          warmupIntensity,
          workingSets,
          repMin,
          repMax,
          category,
          sortOrder: index + 1
        }
      });
    }
  }

  for (const [id, name, caloriesPer100g, proteinPer100g, carbsPer100g, fatPer100g, fiberPer100g] of foodSeeds) {
    await prisma.foodItem.upsert({
      where: { id },
      update: {
        name,
        source: "SEED",
        userId: null,
        brand: null,
        barcode: null,
        canonicalKey: null,
        caloriesPer100g,
        proteinPer100g,
        carbsPer100g,
        fatPer100g,
        fiberPer100g
      },
      create: {
        id,
        name,
        source: "SEED",
        userId: null,
        brand: null,
        barcode: null,
        canonicalKey: null,
        caloriesPer100g,
        proteinPer100g,
        carbsPer100g,
        fatPer100g,
        fiberPer100g
      }
    });
  }

  const systemFoodCount = await prisma.foodItem.count({ where: { userId: null } });
  const openFoodFactsSeeds: Awaited<ReturnType<typeof fetchOpenFoodFactsSeedProducts>> = [];
  for (const product of openFoodFactsSeeds) {
    await prisma.foodItem.upsert({
      where: { barcode: product.barcode },
      update: {
        name: product.name,
        brand: product.brand,
        source: "OPEN_FOOD_FACTS",
        userId: null,
        caloriesPer100g: product.caloriesPer100g,
        proteinPer100g: product.proteinPer100g,
        carbsPer100g: product.carbsPer100g,
        fatPer100g: product.fatPer100g,
        fiberPer100g: product.fiberPer100g,
        sugarPer100g: product.sugarPer100g,
        saltPer100g: product.saltPer100g
      },
      create: {
        id: product.id,
        name: product.name,
        brand: product.brand,
        barcode: product.barcode,
        source: "OPEN_FOOD_FACTS",
        userId: null,
        caloriesPer100g: product.caloriesPer100g,
        proteinPer100g: product.proteinPer100g,
        carbsPer100g: product.carbsPer100g,
        fatPer100g: product.fatPer100g,
        fiberPer100g: product.fiberPer100g,
        sugarPer100g: product.sugarPer100g,
        saltPer100g: product.saltPer100g
      }
    });
  }

  console.log(`Seeded generic foods and ${openFoodFactsSeeds.length} Open Food Facts foods.`);

  const adminEmails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

  if (adminEmails.length > 0) {
    await prisma.user.updateMany({
      where: { email: { in: adminEmails } },
      data: { role: "ADMIN" }
    });
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
