import DocumentMeta from '../components/common/DocumentMeta';
import LearnHero from '../components/learn/LearnHero';
import NutritionFundamentalsSection from '../components/learn/NutritionFundamentalsSection';
import ProteinExplorerSection from '../components/learn/ProteinExplorerSection';
import GainersAndCreatineSection from '../components/learn/GainersAndCreatineSection';
import PreWorkoutAndComparisonSection from '../components/learn/PreWorkoutAndComparisonSection';
import LabelAndTimingSection from '../components/learn/LabelAndTimingSection';
import MythsSafetyFaqSection from '../components/learn/MythsSafetyFaqSection';

export default function LearnPage() {
  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#F5F4F2] page-enter">
      <DocumentMeta
        title="Nutrition Discovery Center — Independent Supplement & Nutrition Guide | RK Nutrition"
        description="Explore nutrition fundamentals, protein types, mass gainers, creatine, pre-workout ingredients, label reading, myths vs. facts, and safety awareness."
      />

      <LearnHero />
      <NutritionFundamentalsSection />
      <ProteinExplorerSection />
      <GainersAndCreatineSection />
      <PreWorkoutAndComparisonSection />
      <LabelAndTimingSection />
      <MythsSafetyFaqSection />
    </div>
  );
}
