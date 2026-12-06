import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { Heart, ArrowRight } from 'lucide-react';
import DonateLink from '../components/common/DonateLink';

const OurMission = () => (
  <>
    <Helmet><title>Our Mission | The FastTrack Madrasah</title></Helmet>

    <header className="border-b border-gray-200">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-gray-900">Our mission</h1>
        <p className="mt-3 text-lg text-gray-600">To help every Muslim read the Qur’an correctly and understand it.</p>
      </div>
    </header>

    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-12">
      <section className="space-y-4 text-gray-700 leading-relaxed">
        <p>
          Many Muslims cannot read the Qur’an accurately, and many who can do not understand what they recite. The gap
          passes from parents to children.
        </p>
        <p>
          The FastTrack Madrasah teaches in structured programs of fixed length: reading from the first letter (QARI),
          tajwīd (TMP), and Arabic with the Islamic sciences (EASI). Classes are live or self-paced, so working adults,
          parents, students and retirees can all take part.
        </p>
        <p className="text-sm text-gray-500">May Allah accept it from us and make it a means of bringing His servants closer to His Book.</p>
      </section>

      <section className="border-t border-gray-200 pt-10">
        <div className="flex items-center gap-4">
          <img src="/founder.jpeg" alt="Dr Abdulquadri Alaka" className="h-20 w-20 rounded-full object-cover" />
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Dr Abdulquadri Alaka</h2>
            <p className="text-sm text-gray-500">Founder and Director</p>
          </div>
        </div>
        <div className="mt-6 space-y-4 text-gray-700 leading-relaxed">
          <p>
            He began his studies young, under scholars of Ahl al-Sunnah wa al-Jamāʿah in South West Nigeria, and holds a
            Higher School Certificate in Arabic and Islamic Sciences. He is continuing advanced study of the classical texts.
          </p>
          <p>
            During his doctoral studies at Massey University, New Zealand, he was General Secretary (2022) and President
            (2023) of the Massey Muslim Society in Palmerston North, gave the Jumuʿah khuṭbah on campus and in the city, and
            taught Qur’an and Islamic Studies.
          </p>
          <p>He is now based in Tauranga, teaching and doing daʿwah.</p>
        </div>
      </section>

      <section className="rounded-xl border border-gray-200 p-6 sm:p-8">
        <h2 className="text-lg font-semibold text-gray-900">Support the madrasah</h2>
        <p className="mt-1 text-gray-600">Donations subsidise students who cannot afford the fees. A ṣadaqah jāriyah.</p>
        <div className="mt-5 flex flex-col sm:flex-row gap-3">
          <DonateLink className="inline-flex items-center justify-center gap-2 rounded-lg bg-wine-700 px-5 py-3 text-sm font-medium text-white hover:bg-wine-800">
            <Heart className="h-4 w-4" /> Donate
          </DonateLink>
          <Link to="/programs" className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 px-5 py-3 text-sm font-medium text-gray-900 hover:bg-gray-50">
            See programs <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </div>
  </>
);

export default OurMission;
