import { BookOpen, FileText, Image as ImageIcon } from 'lucide-react';
import PortalHub from '../components/layout/PortalHub';

const AREAS = [
  { title: 'Blog', description: 'Write and publish posts', icon: BookOpen, href: '/blog/admin' },
  { title: 'Study materials', description: 'Lesson notes, videos and assessments', icon: FileText, href: '/research/admin' },
  { title: 'Brand Studio', description: 'Quote cards and social images', icon: ImageIcon, href: '/academic-dean/studio' },
];

export default function AcademicDeanHub() {
  return <PortalHub title="Academic Dean" areas={AREAS} />;
}
