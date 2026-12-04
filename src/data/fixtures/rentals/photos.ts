import carRoad from "./car-road.webp";
import bikeRoad from "./bike-road.webp";
import suvInterior from "./suv-interior.webp";
import scooterExterior from "./scooter-exterior.webp";

export const rentalPhotos = {
  carRoad: { src: carRoad, alt: "A jeep on the road from Jomsom to Muktinath" },
  bikeRoad: { src: bikeRoad, alt: "Motorcyclists riding through Mustang, Nepal" },
  suvInterior: { src: suvInterior, alt: "Illustrative automatic SUV dashboard and front cabin" },
  scooterExterior: { src: scooterExterior, alt: "Illustrative automatic scooter, seen from the side" },
};

export const rentalPhotoCredits = [
  { title: "Jeep near Jomsom", author: "Smnbhattarai", url: "https://commons.wikimedia.org/wiki/File:Jeep_going_from_Jomsom_to_Muktinath.JPG" },
  { title: "Motorcycle road trip in Mustang", author: "Krishna.Aslami", url: "https://commons.wikimedia.org/wiki/File:Offroad_Nepal.jpg" },
  { title: "Suzuki Jimny interior", author: "Vauxford", url: "https://commons.wikimedia.org/wiki/File:2019_Suzuki_Jimny_AllGrip_Interior.jpg" },
  { title: "Honda Activa side view", author: "Anant77", url: "https://commons.wikimedia.org/wiki/File:Honda_Activa_2006_model.jpg" },
].map((credit) => ({ ...credit, license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" }));
