// F04–F08 synthetic assortment. Rupees before illustrative GST. No market or legal data.
const shelves = {
  "Rice and grains":
    "Sona Masoori rice 5 kg:315|India Gate Basmati rice 1 kg:142|Basmati rice 5 kg:640|Brown rice 1 kg:85|Idli rice 1 kg:58|Poha 500 g:36|Ragi 1 kg:64|Bajra 1 kg:55|Jowar 1 kg:69|Broken wheat 500 g:39",
  "Atta and flour":
    "Aashirvaad atta 5 kg:265|Aashirvaad atta 1 kg:58|Fortune atta 5 kg:249|Pillsbury atta 1 kg:57|Maida 1 kg:50|Besan 500 g:64|Rice flour 500 g:34|Corn flour 100 g:25|Ragi flour 500 g:45|Sooji 1 kg:63",
  "Pulses and dals":
    "Toor dal 1 kg:155|Moong dal 1 kg:124|Chana dal 1 kg:89|Masoor dal 1 kg:112|Urad dal 500 g:72|Kabuli chana 500 g:65|Rajma 500 g:89|Green gram 500 g:58|Black chana 500 g:45|Tata Sampann Toor dal 500 g:84",
  "Cooking oils":
    "Fortune Sunflower oil 1 L:135|Freedom Sunflower oil 5 L:640|Groundnut oil 1 L:185|Fortune mustard oil 1 L:160|Sesame oil 500 ml:150|Coconut oil 500 ml:132|Rice bran oil 1 L:150|Soybean oil 1 L:120|Olive oil 500 ml:455|Groundnut oil 5 L:890",
  Dairy:
    "Amul milk 500 ml:29|Amul milk 1 L:56|Heritage curd 400 g:38|Amul butter 100 g:57|Amul cheese 200 g:136|Amul paneer 200 g:86|Amul ghee 500 ml:315|Heritage buttermilk 200 ml:15|Amul lassi 200 ml:22|Heritage milk 500 ml:30",
  "Biscuits and snacks":
    "Parle-G biscuits 100 g:10|Good Day biscuits 200 g:32|Britannia Marie 250 g:35|Oreo 120 g:29|Lay's chips 50 g:19|Kurkure 90 g:20|Bingo chips 50 g:18|Haldiram bhujia 200 g:56|Salted peanuts 100 g:25|Roasted chana 200 g:48",
  Beverages:
    "Bisleri water 1 L:18|Frooti 200 ml:12|Maaza 600 ml:37|Thums Up 750 ml:39|Sprite 750 ml:38|Real orange juice 1 L:112|Limca 750 ml:40|Coconut water 200 ml:45|Soda 600 ml:18|Rooh Afza 750 ml:169",
  "Spices and masalas":
    "Tata Salt 1 kg:26|Everest chilli powder 100 g:48|Turmeric 100 g:29|Coriander powder 100 g:35|MDH garam masala 100 g:78|Jeera 100 g:52|Mustard seeds 100 g:18|Black pepper 50 g:64|Sambar powder 100 g:49|Biryani masala 50 g:39",
  Vegetables:
    "Tomatoes:36|Onions:39|Potatoes:32|Carrots:55|Beans:68|Brinjal:47|Cabbage:29|Cucumber:40|Green chillies:82|Ginger:135",
  Fruits:
    "Bananas:54|Apples:185|Oranges:89|Grapes:95|Guava:76|Papaya:48|Pomegranate:175|Pears:155|Watermelon:27|Mangoes:110",
  "Personal care":
    "Dettol soap 100 g:37|Colgate toothpaste 100 g:65|Dove soap 100 g:59|Santoor soap 100 g:32|Pears soap 125 g:74|Clinic Plus shampoo 175 ml:102|Parachute oil 200 ml:88|Pepsodent 100 g:57|Lifebuoy 125 g:35|Closeup 150 g:99",
  "Household cleaning":
    "Surf Excel detergent 1 kg:158|Ariel powder 1 kg:205|Vim bar 200 g:23|Harpic 500 ml:98|Lizol 500 ml:105|Rin bar 250 g:25|Wheel 1 kg:69|Vim liquid 500 ml:102|Scrub pads 3 pack:45|Bin liners 30 pack:90",
  "Packaged foods":
    "Maggi noodles 70 g:14|Maggi noodles 280 g:55|Kissan ketchup 500 g:110|MTR dosa mix 500 g:108|Quaker oats 1 kg:179|Kellogg's corn flakes 475 g:192|Ching's noodles 150 g:34|Kissan jam 200 g:78|Pasta 500 g:96|Soya chunks 200 g:47",
  "Tea and coffee":
    "Tata Tea Gold 250 g:142|Red Label 500 g:265|Taj Mahal tea 250 g:166|Bru coffee 100 g:219|Nescafe Classic 50 g:169|Green tea 25 bags:144|Filter coffee 200 g:179|Tata Agni 250 g:78|Wagh Bakri 500 g:270|Bru Gold 50 g:165",
  "Pooja essentials":
    "Camphor 50 g:47|Incense 100 sticks:65|Cotton wicks 100 pack:26|Kumkum 50 g:24|Pooja oil 500 ml:86|Clay diyas 6 pack:58|Dhoop 20 sticks:35|Sandal powder 25 g:57|Sambrani 12 cups:69|Pooja thread 1 roll:15",
};
export const products = Object.entries(shelves).flatMap(([category, s], i) =>
  s.split("|").map((item, j) => {
    const [name, price] = item.split(":"),
      n = i * 10 + j,
      weighed = i === 8 || i === 9;
    return {
      n,
      category,
      name,
      sku: "IN" + String(n).padStart(3, "0"),
      barcode: "990000000" + String(n).padStart(3, "0"),
      unit: weighed ? "kg" : "each",
      unit_price: price,
      purchase_cost: ((Number(price) * (80 + (n % 11))) / 100).toFixed(2),
      perishable: weighed || (i === 4 && j !== 6),
      rate: weighed ? "0" : i === 10 || i === 11 ? "18" : "5",
      supplier: [0, 0, 1, 2, 3, 4, 5, 6, 7, 7, 8, 9, 10, 5, 11][i],
      opening: n === 149 ? 0 : n === 148 ? 3 : weighed ? 45 + j : 65 + (n % 17),
    };
  }),
);
