import { Helmet } from 'react-helmet-async';
import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import {
  Users,
  Eye,
  Mail,
  Phone,
  Calendar,
  CheckCircle,
  Clock,
  AlertCircle,
  XCircle,
  Search,
  ChevronLeft,
  ChevronRight,
  Copy,
  Send,
  X as XIcon2,
  BookOpen,
  GraduationCap,
  UserCheck
} from 'lucide-react';
import { students, teachers, teacherAssignments, supabase, supabaseUrl, supabaseAnonKey } from '../services/supabase';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import { PROGRAMS, PROGRAM_IDS, getProgramName as getConfigProgramName } from '../config/programs';
import { MARKETING_TEMPLATES, getTemplate, previewShell } from '../emails/marketingTemplates';
import { Select } from '../components/common/Picker';

const AdminStudentsList = () => {
  const [loading, setLoading] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [studentsData, setStudentsData] = useState([]);
  const [enrollmentsData, setEnrollmentsData] = useState([]);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [selectedStudentEnrollments, setSelectedStudentEnrollments] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [programFilter, setProgramFilter] = useState('all');
  const [genderFilter, setGenderFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(10);
  const [error, setError] = useState(null);

  // Email functionality state
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailSubject, setEmailSubject] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailTemplateKey, setEmailTemplateKey] = useState('');
  const [showEmailPreview, setShowEmailPreview] = useState(false);

  // Teacher assignment state
  const [showAssignTeacherModal, setShowAssignTeacherModal] = useState(false);
  const [selectedEnrollment, setSelectedEnrollment] = useState(null);
  const [allTeachers, setAllTeachers] = useState([]);
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [assignedTeachers, setAssignedTeachers] = useState({});
  const [lessonPlans, setLessonPlans] = useState([]); // lesson_plans, all programs

  useEffect(() => {
    supabase.from('lesson_plans').select('id, program, name, is_default').order('name')
      .then(({ data }) => setLessonPlans(data || []));
  }, []);

  useEffect(() => {
    loadStudents();
  }, []);

  // Reset to page 1 when search or filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, programFilter, genderFilter]);

  const loadStudents = async () => {
    let progressInterval;
    try {
      setLoading(true);
      setLoadingProgress(0);
      setError(null);

      // Simulate progress
      progressInterval = setInterval(() => {
        setLoadingProgress(prev => {
          if (prev >= 100) return 100;
          if (prev >= 90) return prev;
          return Math.min(prev + Math.random() * 15, 100);
        });
      }, 300);

      // Add timeout to prevent infinite loading
      const timeout = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Request timeout')), 10000)
      );

      const dataFetch = students.getAll();

      // Race between data fetch and timeout
      const { data, error } = await Promise.race([dataFetch, timeout]);

      if (error) {
        console.error('Error loading students:', error);
        setError('Failed to load students');
        toast.error('Failed to load students');
        return;
      }

      setStudentsData(data || []);

      // Load all enrollments
      const { data: enrollments, error: enrollmentsError } = await supabase
        .from('enrollments')
        .select('*')
        .order('created_at', { ascending: false });

      if (enrollmentsError) {
        console.error('Error loading enrollments:', enrollmentsError);
        toast.warning('Failed to load enrollment data');
      } else {
        setEnrollmentsData(enrollments || []);
      }

      setError(null);
    } catch (error) {
      console.error('Error:', error);
      if (error.message === 'Request timeout') {
        setError('Request timed out. Please check your connection and try again.');
        toast.error('Request timed out. Click Retry to load again.');
      } else {
        setError('An error occurred loading students');
        toast.error('An error occurred loading students');
      }
    } finally {
      if (progressInterval) clearInterval(progressInterval);
      setLoadingProgress(100);
      setLoading(false);
    }
  };

  const handleViewStudent = async (student) => {
    setSelectedStudent(student);
    // Get enrollments for this student
    const studentEnrollments = enrollmentsData.filter(e => e.student_id === student.id);
    setSelectedStudentEnrollments(studentEnrollments);
    // Load assigned teachers for this student
    await loadAssignedTeachers(student.id);
    setShowModal(true);
  };

  const copyToClipboard = (text, label) => {
    navigator.clipboard.writeText(text).then(() => {
      toast.success(`${label} copied to clipboard!`);
    }).catch(() => {
      toast.error('Failed to copy');
    });
  };

  // Email functions
  const handleToggleStudentSelection = (studentId) => {
    setSelectedStudentIds(prev =>
      prev.includes(studentId)
        ? prev.filter(id => id !== studentId)
        : [...prev, studentId]
    );
  };

  const handleToggleAllStudents = () => {
    if (selectedStudentIds.length === searchFilteredStudents.length && searchFilteredStudents.length > 0) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(searchFilteredStudents.map(s => s.id));
    }
  };

  const handleOpenEmailModal = (studentId = null) => {
    if (studentId) {
      // Single student email
      setSelectedStudentIds([studentId]);
    }
    // For bulk, use already selected students
    setShowEmailModal(true);
  };

  const handleResendApprovalEmail = async (student) => {
    try {
      setSendingEmail(true);

      // Use the program from the student record (already set when student was created)
      // Fall back to application table if not present
      let program = student.program;
      
      if (!program) {
        const { data: application } = await supabase
          .from('applications')
          .select('program')
          .eq('email', student.email)
          .eq('status', 'approved')
          .order('created_at', { ascending: false })
          .limit(1)
          .single();
        
        program = application?.program || PROGRAM_IDS.ESSENTIALS;
      }

      console.log(`Resending approval email for ${student.email} with program: ${program}`);

      const response = await fetch(
        `${supabaseUrl}/functions/v1/send-payment-instructions`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${supabaseAnonKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            applicantData: {
              full_name: student.full_name,
              email: student.email,
              program: program,
            },
            appUrl: window.location.origin,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Failed to send approval email');
      }

      toast.success(`Approval email resent to ${student.full_name}!`);
    } catch (error) {
      console.error('Error resending approval email:', error);
      toast.error(error.message || 'Failed to resend approval email');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleResendWelcomeEmail = async (student) => {
    try {
      setSendingEmail(true);

      if (!student.auth_user_id) {
        throw new Error('Student does not have an auth account. Cannot generate invite link.');
      }

      // Call edge function to generate recovery link using service role
      const recoveryResponse = await fetch(
        `${supabaseUrl}/functions/v1/generate-student-recovery-link`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${supabaseAnonKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: student.email,
          }),
        }
      );

      const recoveryResult = await recoveryResponse.json();

      if (!recoveryResponse.ok) {
        throw new Error(recoveryResult.error || 'Failed to generate recovery link');
      }

      const inviteLink = recoveryResult.recovery_link;

      if (!inviteLink) {
        throw new Error('No recovery link returned from service');
      }

      // Get the student's primary enrollment to find the program
      const { data: enrollment } = await supabase
        .from('enrollments')
        .select('program')
        .eq('student_id', student.id)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      const program = enrollment?.program || PROGRAM_IDS.ESSENTIALS;

      // Send the welcome email with the new invite link
      const response = await fetch(
        `${supabaseUrl}/functions/v1/send-welcome-email`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${supabaseAnonKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            studentData: {
              full_name: student.full_name,
              email: student.email,
              student_id: student.student_id,  // Uses existing student ID
              program: program,
            },
            inviteLink: inviteLink,
            baseUrl: window.location.origin,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Failed to send welcome email');
      }

      toast.success(`Welcome email resent to ${student.full_name}!`);
    } catch (error) {
      console.error('Error resending welcome email:', error);
      toast.error(error.message || 'Failed to resend welcome email');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleSendEmail = async () => {
    if (selectedStudentIds.length === 0) {
      toast.error('Please select at least one student');
      return;
    }

    if (!emailSubject.trim() || !emailMessage.trim()) {
      toast.error('Please enter both subject and message');
      return;
    }

    setSendingEmail(true);
    try {
      const response = await fetch(
        `${supabaseUrl}/functions/v1/send-student-email`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${supabaseAnonKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            studentIds: selectedStudentIds,
            subject: emailSubject,
            message: emailMessage,
            isHtml: !!emailTemplateKey,
            adultsOnly: !!getTemplate(emailTemplateKey)?.adultsOnly,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Failed to send email');
      }

      toast.success(
        `Email sent successfully to ${result.sent} student${result.sent > 1 ? 's' : ''}!` +
          (result.skippedUnder18 ? ` ${result.skippedUnder18} under 18 (or no date of birth) skipped.` : '')
      );

      if (result.failed > 0) {
        toast.warning(`${result.failed} email${result.failed > 1 ? 's' : ''} failed to send`);
      }

      // Reset form
      setShowEmailModal(false);
      setEmailSubject('');
      setEmailMessage('');
      setEmailTemplateKey('');
      setSelectedStudentIds([]);
    } catch (error) {
      console.error('Error sending email:', error);
      toast.error(error.message || 'Failed to send email');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleUpdateStatus = async (studentId, newStatus) => {
    try {
      const { error } = await students.update(studentId, { status: newStatus });

      if (error) {
        console.error('Error updating status:', error);
        toast.error('Failed to update student status');
        return;
      }

      toast.success('Student status updated successfully');
      setShowModal(false);
      setSelectedStudent(null);
      await loadStudents();
    } catch (error) {
      console.error('Error:', error);
      toast.error('An error occurred updating status');
    }
  };

  // Lesson plan for one enrollment (enrollments.lesson_plan_id): null = the
  // program's default plan (or every course if the program has none).
  const handleUpdateEnrollmentPlan = async (enrollmentId, planId) => {
    const { error } = await supabase
      .from('enrollments')
      .update({ lesson_plan_id: planId })
      .eq('id', enrollmentId);
    if (error) {
      console.error('Error updating lesson plan:', error);
      toast.error('Failed to update lesson plan');
      return;
    }
    toast.success('Lesson plan updated');
    setSelectedStudentEnrollments((list) => list.map((e) => (e.id === enrollmentId ? { ...e, lesson_plan_id: planId } : e)));
    setEnrollmentsData((list) => list.map((e) => (e.id === enrollmentId ? { ...e, lesson_plan_id: planId } : e)));
  };

  const handleUpdateEnrollmentStatus = async (enrollmentId, newStatus) => {
    try {
      const { error } = await supabase
        .from('enrollments')
        .update({ status: newStatus })
        .eq('id', enrollmentId);

      if (error) {
        console.error('Error updating enrollment status:', error);
        toast.error('Failed to update enrollment status');
        return;
      }

      toast.success('Enrollment status updated successfully');

      // Refresh the student data to show updated enrollment status
      if (selectedStudent) {
        const { data: studentData } = await students.getById(selectedStudent.id);
        if (studentData?.enrollments) {
          setSelectedStudentEnrollments(studentData.enrollments);
        }
      }
    } catch (error) {
      console.error('Error:', error);
      toast.error('An error occurred updating enrollment status');
    }
  };

  const closeModal = () => {
    setShowModal(false);
    setSelectedStudent(null);
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'pending_payment':
        return 'bg-yellow-100 text-yellow-800';
      case 'enrolled':
        return 'bg-green-100 text-green-800';
      case 'graduated':
        return 'bg-blue-100 text-blue-800';
      case 'dropout':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'pending_payment':
        return <Clock className="h-5 w-5 text-gray-400" />;
      case 'enrolled':
        return <CheckCircle className="h-5 w-5 text-gray-400" />;
      case 'graduated':
        return <CheckCircle className="h-5 w-5 text-gray-400" />;
      case 'dropout':
        return <XCircle className="h-5 w-5 text-gray-400" />;
      default:
        return <AlertCircle className="h-5 w-5 text-gray-400" />;
    }
  };

  // Teacher assignment functions
  const loadTeachers = async () => {
    const { data, error } = await teachers.getAll();
    if (error) {
      console.error('Error loading teachers:', error);
      toast.error('Failed to load teachers');
      return;
    }
    setAllTeachers(data || []);
  };

  const loadAssignedTeachers = async (studentId) => {
    const { data, error } = await supabase
      .from('teacher_student_assignments')
      .select(`
        *,
        teacher:teachers(id, full_name, staff_id)
      `)
      .eq('student_id', studentId)
      .eq('status', 'assigned');

    if (error) {
      console.error('Error loading assigned teachers:', error);
      return;
    }

    // Group by program
    const assignmentsByProgram = {};
    (data || []).forEach(assignment => {
      if (assignment.program) {
        assignmentsByProgram[assignment.program] = assignment.teacher;
      }
    });
    setAssignedTeachers(assignmentsByProgram);
  };

  const handleOpenAssignTeacher = async (enrollment) => {
    setSelectedEnrollment(enrollment);
    await loadTeachers();
    await loadAssignedTeachers(selectedStudent.id);
    setShowAssignTeacherModal(true);
  };

  const handleAssignTeacher = async () => {
    if (!selectedTeacherId) {
      toast.error('Please select a teacher');
      return;
    }

    if (!selectedEnrollment) {
      toast.error('No enrollment selected');
      return;
    }

    setLoading(true);

    try {
      // Check if there's already an assignment for this student-program combo
      const { data: existing } = await supabase // .single() errors when no row exists; that case is fine
        .from('teacher_student_assignments')
        .select('id, teacher_id, status')
        .eq('student_id', selectedStudent.id)
        .eq('program', selectedEnrollment.program)
        .eq('status', 'assigned')
        .single();

      if (existing) {
        // Check if reassigning to a different teacher
        if (existing.teacher_id !== selectedTeacherId) {
          // Mark the old assignment as removed
          const { error: removeError } = await teacherAssignments.remove(existing.id);

          if (removeError) {
            toast.error('Failed to remove old teacher assignment');
            console.error(removeError);
            return;
          }

          // Create new assignment for the new teacher
          const { error: createError } = await teacherAssignments.assign(
            selectedTeacherId,
            selectedStudent.id,
            selectedEnrollment.program,
            'Reassigned from another teacher'
          );

          if (createError) {
            toast.error('Failed to assign new teacher');
            console.error(createError);
            return;
          }
        } else {
          // Same teacher, no change needed
          toast.info('Student is already assigned to this teacher');
          setShowAssignTeacherModal(false);
          setSelectedTeacherId('');
          return;
        }
      } else {
        // Create new assignment using the assign method
        const { error: createError } = await teacherAssignments.assign(
          selectedTeacherId,
          selectedStudent.id,
          selectedEnrollment.program,
          null
        );

        if (createError) {
          toast.error('Failed to assign teacher');
          console.error(createError);
          return;
        }
      }

      toast.success('Teacher assigned successfully!');
      setShowAssignTeacherModal(false);
      setSelectedTeacherId('');
      await loadAssignedTeachers(selectedStudent.id);
    } catch (error) {
      console.error('Error assigning teacher:', error);
      toast.error('An error occurred');
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-NZ', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  const getProgramName = (program) => {
    return getConfigProgramName(program);
  };

  const getEnrollmentStatusColor = (status) => {
    switch (status) {
      case 'active':
        return 'bg-green-100 text-green-800';
      case 'completed':
        return 'bg-blue-100 text-blue-800';
      case 'withdrawn':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getStudentEnrollments = (studentId) => {
    return enrollmentsData.filter(e => e.student_id === studentId);
  };

  // Filter students by status
  const statusFilteredStudents = statusFilter === 'all'
    ? studentsData
    : studentsData.filter(s => s.status === statusFilter);

  // Filter students by program
  const programFilteredStudents = programFilter === 'all'
    ? statusFilteredStudents
    : statusFilteredStudents.filter(student => {
        const studentEnrollments = getStudentEnrollments(student.id);
        return studentEnrollments.some(e => e.program === programFilter);
      });

  // Filter students by gender
  const genderFilteredStudents = genderFilter === 'all'
    ? programFilteredStudents
    : programFilteredStudents.filter(student => student.gender === genderFilter);

  // Filter students by search query
  const searchFilteredStudents = genderFilteredStudents.filter(student => {
    const query = searchQuery.toLowerCase();
    return (
      student.full_name?.toLowerCase().includes(query) ||
      student.email?.toLowerCase().includes(query) ||
      student.student_id?.toLowerCase().includes(query) ||
      student.phone?.toLowerCase().includes(query)
    );
  });

  // Paginate students
  const totalPages = Math.ceil(searchFilteredStudents.length / pageSize);
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = startIndex + pageSize;
  const paginatedStudents = searchFilteredStudents.slice(startIndex, endIndex);

  const stats = {
    total: studentsData.length,
    enrolled: studentsData.filter(s => s.status === 'enrolled').length,
    graduated: studentsData.filter(s => s.status === 'graduated').length,
    dropout: studentsData.filter(s => s.status === 'dropout').length,
    qariEnrollments: enrollmentsData.filter(e => e.program === PROGRAM_IDS.QARI && e.status === 'active').length,
    essentialsEnrollments: enrollmentsData.filter(e => e.program === PROGRAM_IDS.ESSENTIALS && e.status === 'active').length,
    tajweedEnrollments: enrollmentsData.filter(e => e.program === PROGRAM_IDS.TAJWEED && e.status === 'active').length
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <div className="relative w-24 h-24">
          <svg className="w-24 h-24" viewBox="0 0 80 80">
            <circle
              className="text-gray-200"
              strokeWidth="6"
              stroke="currentColor"
              fill="transparent"
              r="34"
              cx="40"
              cy="40"
            />
            <circle
              className="text-wine-600"
              strokeWidth="6"
              strokeDasharray={213.628}
              strokeDashoffset={213.628 - (213.628 * loadingProgress) / 100}
              strokeLinecap="round"
              stroke="currentColor"
              fill="transparent"
              r="34"
              cx="40"
              cy="40"
              style={{ transform: 'rotate(-90deg)', transformOrigin: '50% 50%' }}
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-lg font-semibold text-gray-700">
              {Math.round(loadingProgress)}%
            </span>
          </div>
        </div>
        <p className="mt-4 text-gray-600">
          {loadingProgress < 30 && 'Connecting...'}
          {loadingProgress >= 30 && loadingProgress < 60 && 'Fetching students...'}
          {loadingProgress >= 60 && loadingProgress < 90 && 'Processing data...'}
          {loadingProgress >= 90 && 'Almost there...'}
        </p>
      </div>
    );
  }

  if (error && studentsData.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <div className="text-center max-w-md">
          <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Failed to Load Students</h3>
          <p className="text-gray-600 mb-6">{error}</p>
          <Button onClick={loadStudents} variant="primary">
            Retry
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <Helmet><title>Students Management | The FastTrack Madrasah</title></Helmet>
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900">Students Management</h2>
          <p className="text-sm sm:text-base text-gray-600 mt-1">
            View and manage all students
          </p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 sm:gap-4">
        <div className="bg-white p-3 sm:p-4 rounded-lg border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs sm:text-sm text-gray-600">Total Students</div>
              <div className="text-xl sm:text-2xl font-bold text-gray-900">{stats.total}</div>
            </div>
            <Users className="h-6 w-6 sm:h-8 sm:w-8 text-gray-400" />
          </div>
        </div>

        <div className="bg-white p-3 sm:p-4 rounded-lg border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs sm:text-sm text-gray-600">Enrolled</div>
              <div className="text-xl sm:text-2xl font-bold text-gray-900">{stats.enrolled}</div>
            </div>
            <CheckCircle className="h-6 w-6 sm:h-8 sm:w-8 text-gray-400" />
          </div>
        </div>

        <div className="bg-white p-3 sm:p-4 rounded-lg border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs sm:text-sm text-gray-600">Graduated</div>
              <div className="text-xl sm:text-2xl font-bold text-gray-900">{stats.graduated}</div>
            </div>
            <CheckCircle className="h-6 w-6 sm:h-8 sm:w-8 text-gray-400" />
          </div>
        </div>

        <div className="bg-white p-3 sm:p-4 rounded-lg border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs sm:text-sm text-gray-600">Dropout</div>
              <div className="text-xl sm:text-2xl font-bold text-gray-900">{stats.dropout}</div>
            </div>
            <XCircle className="h-6 w-6 sm:h-8 sm:w-8 text-gray-400" />
          </div>
        </div>

        <div className="bg-white p-3 sm:p-4 rounded-lg border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs sm:text-sm text-gray-600">QARI</div>
              <div className="text-xl sm:text-2xl font-bold text-gray-900">{stats.qariEnrollments}</div>
            </div>
            <BookOpen className="h-6 w-6 sm:h-8 sm:w-8 text-gray-400" />
          </div>
        </div>

        <div className="bg-white p-3 sm:p-4 rounded-lg border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs sm:text-sm text-gray-600">Essentials</div>
              <div className="text-xl sm:text-2xl font-bold text-gray-900">{stats.essentialsEnrollments}</div>
            </div>
            <BookOpen className="h-6 w-6 sm:h-8 sm:w-8 text-gray-400" />
          </div>
        </div>

        <div className="bg-white p-3 sm:p-4 rounded-lg border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs sm:text-sm text-gray-600">Tajweed</div>
              <div className="text-xl sm:text-2xl font-bold text-gray-900">{stats.tajweedEnrollments}</div>
            </div>
            <GraduationCap className="h-6 w-6 sm:h-8 sm:w-8 text-gray-400" />
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-white p-3 sm:p-4 rounded-lg border border-gray-200">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, email, student ID, or phone..."
            className="w-full pl-10 pr-4 py-2 border-0 focus:ring-0 focus:outline-none text-sm"
          />
        </div>
      </div>

      {/* Filters and Bulk Actions */}
      <div className="space-y-3 sm:space-y-4">
        {/* Status Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
          <div className="flex-1">
            <label className="text-xs sm:text-sm font-medium text-gray-700 mb-2 block">Filter by Status</label>
            <div className="flex gap-2 overflow-x-auto pb-2 sm:pb-0">
              {['all', 'pending_payment', 'enrolled', 'graduated', 'dropout'].map((filter) => (
                <button
                  key={filter}
                  onClick={() => setStatusFilter(filter)}
                  className={`px-3 sm:px-4 py-2 rounded-md text-xs sm:text-sm font-medium capitalize whitespace-nowrap transition-colors ${
                    statusFilter === filter
                      ? 'bg-wine-600 text-white'
                      : 'bg-white text-gray-700 border border-gray-200 hover:border-gray-300'
                  }`}
                >
                  {filter === 'pending_payment' ? 'Pending Payment' : filter}
                </button>
              ))}
            </div>
          </div>

          {selectedStudentIds.length > 0 && (
            <div className="flex items-center gap-2 sm:gap-3">
              <span className="text-xs sm:text-sm text-gray-600">
                {selectedStudentIds.length} selected
              </span>
              <Button
                onClick={() => handleOpenEmailModal()}
                variant="primary"
                className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm px-3 sm:px-4 py-1.5 sm:py-2"
              >
                <Send className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden xs:inline">Send Bulk Email</span>
                <span className="xs:hidden">Email</span>
              </Button>
            </div>
          )}
        </div>

        {/* Program Filter */}
        <div>
          <label className="text-xs sm:text-sm font-medium text-gray-700 mb-2 block">Filter by Program</label>
          <div className="flex gap-2 overflow-x-auto pb-2 sm:pb-0">
            {[
              { value: 'all', label: 'All Programs' },
              { value: PROGRAM_IDS.QARI, label: PROGRAMS[PROGRAM_IDS.QARI].shortName },
              { value: PROGRAM_IDS.ESSENTIALS, label: PROGRAMS[PROGRAM_IDS.ESSENTIALS].shortName },
              { value: PROGRAM_IDS.TAJWEED, label: PROGRAMS[PROGRAM_IDS.TAJWEED].shortName }
            ].map((filter) => (
              <button
                key={filter.value}
                onClick={() => setProgramFilter(filter.value)}
                className={`px-3 sm:px-4 py-2 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  programFilter === filter.value
                    ? 'bg-wine-600 text-white'
                    : 'bg-white text-gray-700 border border-gray-200 hover:border-gray-300'
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        {/* Gender Filter */}
        <div>
          <label className="text-xs sm:text-sm font-medium text-gray-700 mb-2 block">Filter by Gender</label>
          <div className="flex gap-2 overflow-x-auto pb-2 sm:pb-0">
            {['all', 'male', 'female'].map((filter) => (
              <button
                key={filter}
                onClick={() => setGenderFilter(filter)}
                className={`px-3 sm:px-4 py-2 rounded-md text-xs sm:text-sm font-medium capitalize whitespace-nowrap transition-colors ${
                  genderFilter === filter
                    ? 'bg-wine-600 text-white'
                    : 'bg-white text-gray-700 border border-gray-200 hover:border-gray-300'
                }`}
              >
                {filter}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Students List */}
      {paginatedStudents.length === 0 ? (
        <div className="bg-white p-8 rounded-lg border border-gray-200">
          <p className="text-center text-gray-600">
            {searchQuery ? 'No students found matching your search' : 'No students found'}
          </p>
        </div>
      ) : (
        <>
          {/* Select All Filtered Students */}
          <div className="flex items-center justify-between">
            <button
              onClick={handleToggleAllStudents}
              className="text-xs sm:text-sm text-gray-600 hover:text-gray-900 font-medium"
            >
              {selectedStudentIds.length === searchFilteredStudents.length && searchFilteredStudents.length > 0
                ? `Deselect All (${searchFilteredStudents.length})`
                : `Select All Filtered (${searchFilteredStudents.length})`}
            </button>
            {selectedStudentIds.length > 0 && (
              <span className="text-xs sm:text-sm text-gray-600">
                {selectedStudentIds.length} of {searchFilteredStudents.length} selected
              </span>
            )}
          </div>

          <div className="grid gap-3 sm:gap-4">
            {paginatedStudents.map((student) => (
              <div key={student.id} className="bg-white p-4 rounded-lg border border-gray-200 hover:border-gray-300 transition-colors">
                <div className="flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-4">
                  {/* Checkbox for bulk selection */}
                  <div className="pt-1 hidden sm:block">
                    <input
                      type="checkbox"
                      checked={selectedStudentIds.includes(student.id)}
                      onChange={() => handleToggleStudentSelection(student.id)}
                      className="h-4 w-4 text-wine-600 focus:ring-wine-500 border-gray-300 rounded cursor-pointer"
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 mb-3">
                      <div className="flex items-center gap-2">
                        {/* Checkbox on mobile - inline with name */}
                        <div className="sm:hidden">
                          <input
                            type="checkbox"
                            checked={selectedStudentIds.includes(student.id)}
                            onChange={() => handleToggleStudentSelection(student.id)}
                            className="h-4 w-4 text-wine-600 focus:ring-wine-500 border-gray-300 rounded cursor-pointer"
                          />
                        </div>
                        <h3 className="text-base sm:text-lg font-semibold text-gray-900 truncate">
                          {student.full_name}
                        </h3>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        {getStatusIcon(student.status)}
                        <span className={`px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full text-xs font-semibold ${getStatusColor(student.status)}`}>
                          {student.status === 'pending_payment' ? 'Pending Payment' : student.status}
                        </span>
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-2 sm:gap-4 text-xs sm:text-sm text-gray-600">
                      <div className="flex items-center gap-2 min-w-0">
                        <Mail className="h-3 w-3 sm:h-4 sm:w-4 flex-shrink-0" />
                        <span className="truncate">{student.email}</span>
                        <button
                          onClick={() => copyToClipboard(student.email, 'Email')}
                          className="ml-1 p-1 hover:bg-gray-100 rounded transition-colors flex-shrink-0"
                          title="Copy email"
                        >
                          <Copy className="h-3 w-3 text-gray-500" />
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <Phone className="h-3 w-3 sm:h-4 sm:w-4 flex-shrink-0" />
                        {student.phone}
                      </div>
                      <div className="flex items-center gap-2">
                        <Calendar className="h-3 w-3 sm:h-4 sm:w-4 flex-shrink-0" />
                        {student.status === 'pending_payment' ? 'Applied' : 'Enrolled'}: {formatDate(student.enrolled_date)}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-3 flex-wrap">
                      <span className="text-xs sm:text-sm text-gray-500 font-mono">{student.student_id || 'No ID yet'}</span>
                      {getStudentEnrollments(student.id).length > 0 && (
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs text-gray-500">Programs:</span>
                          {getStudentEnrollments(student.id).map((enrollment) => (
                            <span
                              key={enrollment.id}
                              className="px-2 py-1 rounded text-xs font-medium bg-gray-100 text-gray-700 border border-gray-200"
                            >
                              {PROGRAMS[enrollment.program]?.shortName || enrollment.program}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex sm:flex-col gap-2 w-full sm:w-auto sm:ml-4">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleViewStudent(student)}
                      className="flex-1 sm:flex-none text-xs sm:text-sm"
                    >
                      <Eye className="h-3 w-3 sm:h-4 sm:w-4 sm:mr-1" />
                      <span className="hidden xs:inline">View Details</span>
                      <span className="xs:hidden">View</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleOpenEmailModal(student.id)}
                      className="flex-1 sm:flex-none flex items-center gap-1 text-xs sm:text-sm"
                    >
                      <Send className="h-3 w-3 sm:h-4 sm:w-4" />
                      <span className="hidden xs:inline">Send Email</span>
                      <span className="xs:hidden">Email</span>
                    </Button>
                    {student.status === 'pending_payment' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleResendApprovalEmail(student)}
                        disabled={sendingEmail}
                        className="flex-1 sm:flex-none flex items-center gap-1 text-wine-600 hover:text-wine-700 hover:border-wine-600 text-xs sm:text-sm"
                      >
                        <Mail className="h-3 w-3 sm:h-4 sm:w-4" />
                        {sendingEmail ? 'Sending...' : <><span className="hidden xs:inline">Resend Approval</span><span className="xs:hidden">Approval</span></>}
                      </Button>
                    )}
                    {student.status === 'enrolled' && student.student_id && student.auth_user_id && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleResendWelcomeEmail(student)}
                        disabled={sendingEmail}
                        className="flex-1 sm:flex-none flex items-center gap-1 text-blue-600 hover:text-blue-700 hover:border-blue-600 text-xs sm:text-sm"
                      >
                        <Mail className="h-3 w-3 sm:h-4 sm:w-4" />
                        {sendingEmail ? 'Sending...' : <><span className="hidden xs:inline">Resend Welcome</span><span className="xs:hidden">Welcome</span></>}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <Card>
              <div className="flex items-center justify-between">
                <div className="text-sm text-gray-600">
                  Showing {startIndex + 1}-{Math.min(endIndex, searchFilteredStudents.length)} of {searchFilteredStudents.length} students
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    disabled={currentPage === 1}
                  >
                    <ChevronLeft className="h-4 w-4 mr-1" />
                    Previous
                  </Button>
                  <div className="flex items-center gap-2">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                      <button
                        key={page}
                        onClick={() => setCurrentPage(page)}
                        className={`w-8 h-8 rounded-lg text-sm font-medium ${
                          currentPage === page
                            ? 'bg-wine-600 text-white'
                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                      >
                        {page}
                      </button>
                    ))}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                    disabled={currentPage === totalPages}
                  >
                    Next
                    <ChevronRight className="h-4 w-4 ml-1" />
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </>
      )}

      {/* Student Details Modal */}
      {showModal && selectedStudent && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 overflow-y-auto">
          <div className="flex min-h-full items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b px-4 sm:px-6 py-3 sm:py-4">
              <h2 className="text-xl sm:text-2xl font-bold text-gray-900">
                Student Details
              </h2>
            </div>

            <div className="p-4 sm:p-6 space-y-4 sm:space-y-6">
              {/* Basic Info */}
              <div className="bg-gray-50 rounded-lg p-3 sm:p-4">
                <h3 className="text-sm sm:text-base font-semibold text-gray-900 mb-3 flex items-center gap-2">
                  <Users className="h-4 w-4 sm:h-5 sm:w-5" />
                  Personal Information
                </h3>
                <div className="grid sm:grid-cols-2 gap-3 sm:gap-4 text-xs sm:text-sm">
                  <div>
                    <p className="text-gray-600">Full Name</p>
                    <p className="font-semibold">{selectedStudent.full_name}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Student ID</p>
                    <p className="font-mono font-semibold">{selectedStudent.student_id}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Email</p>
                    <div className="flex items-center gap-2">
                      <p className="font-semibold">{selectedStudent.email}</p>
                      <button
                        onClick={() => copyToClipboard(selectedStudent.email, 'Email')}
                        className="p-1 hover:bg-gray-100 rounded transition-colors"
                        title="Copy email"
                      >
                        <Copy className="h-3 w-3 text-gray-500" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <p className="text-gray-600">Phone</p>
                    <p className="font-semibold">{selectedStudent.phone}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Gender</p>
                    <p className="font-semibold capitalize">{selectedStudent.gender}</p>
                  </div>
                </div>
              </div>

              {/* Enrollment Info */}
              <div className="bg-wine-50 rounded-lg p-3 sm:p-4">
                <h3 className="text-sm sm:text-base font-semibold text-gray-900 mb-3">
                  Student Status
                </h3>
                <div className="grid sm:grid-cols-2 gap-3 sm:gap-4 text-xs sm:text-sm">
                  <div>
                    <p className="text-gray-600">{selectedStudent.status === 'pending_payment' ? 'Application Date' : 'Enrollment Date'}</p>
                    <p className="font-semibold">{formatDate(selectedStudent.enrolled_date)}</p>
                  </div>
                  <div>
                    <p className="text-gray-600">Status</p>
                    <div className="flex items-center gap-2">
                      {getStatusIcon(selectedStudent.status)}
                      <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getStatusColor(selectedStudent.status)}`}>
                        {selectedStudent.status === 'pending_payment' ? 'Pending Payment' : selectedStudent.status}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Program Enrollments */}
              {selectedStudentEnrollments.length > 0 && (
                <div>
                  <h3 className="text-sm sm:text-base font-semibold text-gray-900 mb-3 sm:mb-4 flex items-center gap-2">
                    <BookOpen className="h-4 w-4 sm:h-5 sm:w-5" />
                    Program Enrollments ({selectedStudentEnrollments.length})
                  </h3>
                  <div className="space-y-3 sm:space-y-4">
                    {selectedStudentEnrollments.map((enrollment) => (
                      <div
                        key={enrollment.id}
                        className={`rounded-lg p-3 sm:p-4 border-2 ${
                          enrollment.program === PROGRAM_IDS.TAJWEED
                            ? 'bg-purple-50 border-purple-200'
                            : enrollment.program === PROGRAM_IDS.QARI
                            ? 'bg-wine-50 border-wine-200'
                            : 'bg-blue-50 border-blue-200'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
                          <h4 className="text-sm sm:text-base font-semibold text-gray-900">
                            {getProgramName(enrollment.program)}
                          </h4>
                          <span className={`px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full text-xs font-semibold ${getEnrollmentStatusColor(enrollment.status)} self-start sm:self-auto`}>
                            {enrollment.status}
                          </span>
                        </div>
                        <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4 text-xs sm:text-sm mb-3">
                          <div>
                            <p className="text-gray-600">Total Fees</p>
                            <p className="font-semibold">${enrollment.total_fees?.toFixed(2)}</p>
                          </div>
                          <div>
                            <p className="text-gray-600">Paid</p>
                            <p className="font-semibold text-green-700">${enrollment.total_paid?.toFixed(2)}</p>
                          </div>
                          <div>
                            <p className="text-gray-600">Balance</p>
                            <p className={`font-semibold ${enrollment.balance_remaining > 0 ? 'text-amber-700' : 'text-green-700'}`}>
                              ${enrollment.balance_remaining?.toFixed(2)}
                            </p>
                          </div>
                        </div>
                        <div className="grid sm:grid-cols-2 gap-3 sm:gap-4 text-xs sm:text-sm">
                          <div>
                            <p className="text-gray-600">Payment Type</p>
                            <p className="font-semibold capitalize">{enrollment.payment_type?.replace('_', ' ')}</p>
                          </div>
                          <div>
                            <p className="text-gray-600">Duration</p>
                            <p className="font-semibold">{enrollment.program_duration_months} months</p>
                          </div>
                          <div>
                            <p className="text-gray-600">{enrollment.status === 'pending_payment' ? 'Applied On' : 'Enrolled On'}</p>
                            <p className="font-semibold">{formatDate(enrollment.enrolled_date)}</p>
                          </div>
                          {enrollment.expected_graduation_date && (
                            <div>
                              <p className="text-gray-600">Expected Graduation</p>
                              <p className="font-semibold">{formatDate(enrollment.expected_graduation_date)}</p>
                            </div>
                          )}
                        </div>

                        {/* Assigned Teacher */}
                        <div className="mt-3 sm:mt-4 pt-3 sm:pt-4 border-t border-gray-300">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                            <div className="flex-1">
                              <p className="text-xs sm:text-sm text-gray-600 mb-1 flex items-center gap-1">
                                <UserCheck className="h-3 w-3 sm:h-4 sm:w-4" />
                                Assigned Teacher
                              </p>
                              {assignedTeachers[enrollment.program] ? (
                                <p className="text-sm sm:text-base font-semibold text-gray-900">
                                  {assignedTeachers[enrollment.program].full_name}
                                  <span className="text-gray-500 text-xs sm:text-sm ml-2">
                                    (Staff ID: {assignedTeachers[enrollment.program].staff_id})
                                  </span>
                                </p>
                              ) : (
                                <p className="text-xs sm:text-sm text-gray-500 italic">No teacher assigned</p>
                              )}
                            </div>
                            <Button
                              onClick={() => handleOpenAssignTeacher(enrollment)}
                              className="text-xs sm:text-sm w-full sm:w-auto"
                              size="sm"
                            >
                              <UserCheck className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />
                              {assignedTeachers[enrollment.program] ? 'Change Teacher' : 'Assign Teacher'}
                            </Button>
                          </div>
                        </div>

                        {/* Admin Notes - Show alert for subscription cancellations */}
                        {enrollment.admin_notes && (
                          <div className={`mt-4 p-3 rounded-lg border ${
                            enrollment.admin_notes.includes('SUBSCRIPTION CANCELED')
                              ? 'bg-red-50 border-red-300'
                              : 'bg-gray-50 border-gray-300'
                          }`}>
                            <div className="flex items-start gap-2">
                              {enrollment.admin_notes.includes('SUBSCRIPTION CANCELED') && (
                                <AlertCircle className="h-5 w-5 text-red-600 flex-shrink-0 mt-0.5" />
                              )}
                              <div className="flex-1">
                                <p className={`text-xs font-semibold mb-1 ${
                                  enrollment.admin_notes.includes('SUBSCRIPTION CANCELED')
                                    ? 'text-red-900'
                                    : 'text-gray-700'
                                }`}>
                                  Admin Notes
                                  {enrollment.admin_notes.includes('SUBSCRIPTION CANCELED') && (
                                    <span className="ml-2 px-2 py-0.5 bg-red-200 text-red-900 rounded text-xs">
                                      ACTION REQUIRED
                                    </span>
                                  )}
                                </p>
                                <p className={`text-xs whitespace-pre-wrap ${
                                  enrollment.admin_notes.includes('SUBSCRIPTION CANCELED')
                                    ? 'text-red-800'
                                    : 'text-gray-600'
                                }`}>
                                  {enrollment.admin_notes}
                                </p>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Lesson plan: which of the program's courses this student sees */}
                        {lessonPlans.some((p) => p.program === enrollment.program) && (() => {
                          const plans = lessonPlans.filter((p) => p.program === enrollment.program);
                          const def = plans.find((p) => p.is_default);
                          return (
                            <div className="mt-3 sm:mt-4 pt-3 sm:pt-4 border-t border-gray-300">
                              <label className="block text-xs font-semibold text-gray-700 mb-1.5" htmlFor={`plan-${enrollment.id}`}>
                                Lesson plan
                              </label>
                              <Select
                                id={`plan-${enrollment.id}`}
                                value={enrollment.lesson_plan_id || ''}
                                onChange={(e) => handleUpdateEnrollmentPlan(enrollment.id, e.target.value || null)}
                                className="w-full sm:w-auto px-3 py-1.5 border border-gray-300 rounded-lg text-xs"
                              >
                                <option value="">{def ? `Program default (${def.name})` : 'Program default (all courses)'}</option>
                                {plans.map((p) => (
                                  <option key={p.id} value={p.id}>{p.name}</option>
                                ))}
                              </Select>
                            </div>
                          );
                        })()}

                        {/* Update Enrollment Status */}
                        <div className="mt-3 sm:mt-4 pt-3 sm:pt-4 border-t border-gray-300">
                          <p className="text-xs font-semibold text-gray-700 mb-2">Update Enrollment Status</p>
                          <div className="grid grid-cols-2 sm:flex gap-2">
                            {enrollment.status !== 'active' && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-green-300 text-green-700 hover:bg-green-50 text-xs"
                                onClick={() => handleUpdateEnrollmentStatus(enrollment.id, 'active')}
                              >
                                <CheckCircle className="h-3 w-3 mr-1" />
                                Set Active
                              </Button>
                            )}
                            {enrollment.status !== 'withdrawn' && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-red-300 text-red-700 hover:bg-red-50 text-xs"
                                onClick={() => handleUpdateEnrollmentStatus(enrollment.id, 'withdrawn')}
                              >
                                <XCircle className="h-3 w-3 mr-1" />
                                Withdraw
                              </Button>
                            )}
                            {enrollment.status !== 'completed' && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-blue-300 text-blue-700 hover:bg-blue-50 text-xs"
                                onClick={() => handleUpdateEnrollmentStatus(enrollment.id, 'completed')}
                              >
                                <GraduationCap className="h-3 w-3 mr-1" />
                                Mark Completed
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedStudentEnrollments.length === 0 && (
                <div className="bg-gray-50 rounded-lg p-6 text-center">
                  <AlertCircle className="h-12 w-12 text-gray-400 mx-auto mb-2" />
                  <p className="text-gray-600">No program enrollments found for this student</p>
                </div>
              )}

              {/* Update Status */}
              {selectedStudent.status !== 'graduated' && (
                <div className="border-t pt-3 sm:pt-4">
                  <h3 className="text-sm sm:text-base font-semibold text-gray-900 mb-3">Update Status</h3>
                  <div className="grid grid-cols-2 sm:flex gap-2 sm:gap-3">
                    {selectedStudent.status !== 'enrolled' && (
                      <Button
                        variant="primary"
                        onClick={() => handleUpdateStatus(selectedStudent.id, 'enrolled')}
                      >
                        Mark as Enrolled
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      className="border-blue-300 text-blue-700 hover:bg-blue-50"
                      onClick={() => handleUpdateStatus(selectedStudent.id, 'graduated')}
                    >
                      Mark as Graduated
                    </Button>
                    <Button
                      variant="outline"
                      className="border-red-300 text-red-700 hover:bg-red-50"
                      onClick={() => handleUpdateStatus(selectedStudent.id, 'dropout')}
                    >
                      Mark as Dropout
                    </Button>
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <Button variant="secondary" onClick={closeModal}>
                  Close
                </Button>
              </div>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* Email Preview Modal */}
      {showEmailPreview && (() => {
        const firstStudent = studentsData.find((s) => s.id === selectedStudentIds[0]) || { full_name: '(Recipient Name)', referral_code: '(code)' };
        const substitute = (text) =>
          (text || '')
            .replace(/\{\{full_name\}\}/g, firstStudent.full_name || '')
            .replace(/\{\{referral_code\}\}/g, firstStudent.referral_code || '');
        const previewSubject = substitute(emailSubject);
        const previewBody = substitute(emailMessage);
        return (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-2 sm:p-4 z-[60]">
            <div className="bg-white rounded-lg max-w-3xl w-full max-h-[90vh] overflow-hidden flex flex-col">
              <div className="p-4 sm:p-6 border-b flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">Email preview</h2>
                  <p className="text-sm text-gray-600 mt-1">
                    Showing how <strong>{firstStudent.full_name}</strong> will see this email. Variables are substituted per recipient at send time.
                  </p>
                </div>
                <button
                  onClick={() => setShowEmailPreview(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <XIcon2 className="h-6 w-6" />
                </button>
              </div>
              <div className="px-4 sm:px-6 py-3 border-b bg-gray-50 text-sm">
                <div><span className="text-gray-500">To:</span> <strong>{firstStudent.email || '(email)'}</strong></div>
                <div className="mt-1"><span className="text-gray-500">Subject:</span> <strong>{previewSubject}</strong></div>
              </div>
              <div className="flex-1 overflow-auto bg-gray-100 p-4">
                {emailTemplateKey ? (
                  <iframe
                    title="Email preview"
                    srcDoc={previewShell(previewSubject, previewBody)}
                    className="w-full min-h-[500px] bg-white rounded border border-gray-200"
                  />
                ) : (
                  <div className="bg-white rounded border border-gray-200 p-6 whitespace-pre-wrap text-gray-800">
                    {previewBody}
                  </div>
                )}
              </div>
              <div className="p-4 border-t flex justify-end gap-3">
                <Button variant="secondary" onClick={() => setShowEmailPreview(false)}>
                  Close preview
                </Button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Email Composition Modal */}
      {showEmailModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-2 sm:p-4 z-50">
          <div className="bg-white rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-4 sm:p-6">
              {/* Header */}
              <div className="flex items-center justify-between mb-4 sm:mb-6">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-gray-900">Send Email</h2>
                  <p className="text-xs sm:text-sm text-gray-600 mt-1">
                    Sending to {selectedStudentIds.length} student{selectedStudentIds.length > 1 ? 's' : ''}
                  </p>
                </div>
                <button
                  onClick={() => {
                    setShowEmailModal(false);
                    setEmailSubject('');
                    setEmailMessage('');
                  }}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <XIcon2 className="h-6 w-6" />
                </button>
              </div>

              {/* Email Form */}
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Template
                  </label>
                  <Select
                    value={emailTemplateKey}
                    onChange={(e) => {
                      const key = e.target.value;
                      setEmailTemplateKey(key);
                      if (key) {
                        const tpl = getTemplate(key);
                        if (tpl) {
                          setEmailSubject(tpl.subject);
                          setEmailMessage(tpl.body);
                        }
                      } else {
                        setEmailSubject('');
                        setEmailMessage('');
                      }
                    }}
                    disabled={sendingEmail}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-wine-500 focus:border-transparent bg-white"
                  >
                    <option value="">— Custom (plain text) —</option>
                    {MARKETING_TEMPLATES.map((t) => (
                      <option key={t.key} value={t.key}>{t.label}</option>
                    ))}
                  </Select>
                  {emailTemplateKey && (
                    <p className="mt-2 text-xs text-gray-500">
                      {getTemplate(emailTemplateKey)?.description} — variables like <code className="bg-gray-100 px-1 rounded">{'{{full_name}}'}</code> and <code className="bg-gray-100 px-1 rounded">{'{{referral_code}}'}</code> are substituted per recipient.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Subject
                  </label>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    placeholder="Enter email subject..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-wine-500 focus:border-transparent"
                    disabled={sendingEmail}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {emailTemplateKey ? 'HTML body (template)' : 'Message'}
                  </label>
                  <textarea
                    value={emailMessage}
                    onChange={(e) => setEmailMessage(e.target.value)}
                    placeholder={emailTemplateKey ? 'Edit the HTML before sending...' : 'Enter your message...'}
                    rows={10}
                    className={`w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-wine-500 focus:border-transparent resize-none ${emailTemplateKey ? 'font-mono text-xs' : ''}`}
                    disabled={sendingEmail}
                  />
                  <p className="mt-2 text-sm text-gray-500">
                    {emailTemplateKey
                      ? 'Template HTML — preview before sending.'
                      : 'Your message will be automatically formatted with The FastTrack Madrasah branding.'}
                  </p>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-3 mt-6 pt-6 border-t">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setShowEmailModal(false);
                    setEmailSubject('');
                    setEmailMessage('');
                    setEmailTemplateKey('');
                  }}
                  disabled={sendingEmail}
                >
                  Cancel
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setShowEmailPreview(true)}
                  disabled={sendingEmail || !emailSubject.trim() || !emailMessage.trim() || selectedStudentIds.length === 0}
                  className="flex items-center gap-2"
                >
                  <Eye className="h-4 w-4" />
                  Preview
                </Button>
                <Button
                  variant="primary"
                  onClick={handleSendEmail}
                  disabled={sendingEmail || !emailSubject.trim() || !emailMessage.trim()}
                  className="flex items-center gap-2"
                >
                  {sendingEmail ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                      Sending...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      Send Email
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Assign Teacher Modal */}
      {showAssignTeacherModal && selectedEnrollment && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-2 sm:p-4 z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full">
            <div className="p-4 sm:p-6">
              <div className="flex items-center gap-2 sm:gap-3 mb-4 sm:mb-6">
                <div className="p-2 sm:p-3 bg-wine-100 rounded-full flex-shrink-0">
                  <UserCheck className="h-5 w-5 sm:h-6 sm:w-6 text-wine-600" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-xl font-bold text-gray-900">Assign Teacher</h2>
                  <p className="text-xs sm:text-sm text-gray-600 truncate">
                    {getProgramName(selectedEnrollment.program)}
                  </p>
                </div>
              </div>

              <div className="mb-4 sm:mb-6">
                <p className="text-xs sm:text-sm text-gray-700 mb-2">
                  Student: <span className="font-semibold">{selectedStudent?.full_name}</span>
                </p>
                {assignedTeachers[selectedEnrollment.program] && (
                  <p className="text-xs sm:text-sm text-gray-600 mb-4">
                    Current Teacher: <span className="font-semibold">{assignedTeachers[selectedEnrollment.program].full_name}</span>
                  </p>
                )}
              </div>

              <div className="mb-4 sm:mb-6">
                <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-2">
                  Select Teacher *
                </label>
                <Select
                  value={selectedTeacherId}
                  onChange={(e) => setSelectedTeacherId(e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-wine-500 focus:border-wine-500"
                >
                  <option value="">-- Choose a teacher --</option>
                  {allTeachers
                    .filter(t => t.is_active)
                    .map(teacher => (
                      <option key={teacher.id} value={teacher.id}>
                        {teacher.full_name} (Staff ID: {teacher.staff_id})
                      </option>
                    ))}
                </Select>
              </div>

              <div className="flex gap-3">
                <Button
                  onClick={() => {
                    setShowAssignTeacherModal(false);
                    setSelectedTeacherId('');
                    setSelectedEnrollment(null);
                  }}
                  variant="secondary"
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleAssignTeacher}
                  disabled={loading || !selectedTeacherId}
                  className="flex-1"
                >
                  {loading ? (
                    <>
                      <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></div>
                      Assigning...
                    </>
                  ) : (
                    <>
                      <UserCheck className="h-5 w-5 mr-2" />
                      Assign Teacher
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminStudentsList;
