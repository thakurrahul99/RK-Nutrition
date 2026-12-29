import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Star, MessageSquare, CheckCircle, ShieldCheck, Edit3, Trash2, Lock } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useConfirmation } from '../../context/ConfirmationContext';

export default function ProductReviews({ productId, productName }) {
  const { isAuthenticated, isClientAdmin } = useAuth();
  const { confirm } = useConfirmation();

  const [reviews, setReviews] = useState([]);
  const [averageRating, setAverageRating] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingReviewId, setEditingReviewId] = useState(null);
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewText, setReviewText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState('');
  const [error, setError] = useState(null);

  const fetchReviews = useCallback(async () => {
    if (!productId) return;
    setIsLoading(true);
    const res = await apiRequest(`/products/${encodeURIComponent(productId)}/reviews`);
    if (res.success && Array.isArray(res.reviews)) {
      setReviews(res.reviews);
      setAverageRating(Number(res.averageRating) || 0);
    }
    setIsLoading(false);
  }, [productId]);

  useEffect(() => {
    fetchReviews();
  }, [fetchReviews]);

  const userHasReviewed = reviews.some((r) => r.isOwnReview);

  const resetForm = () => {
    setEditingReviewId(null);
    setRating(5);
    setHoverRating(0);
    setReviewTitle('');
    setReviewText('');
    setError(null);
  };

  const handleOpenEdit = (rev) => {
    setEditingReviewId(rev.id);
    setRating(Number(rev.rating) || 5);
    setReviewTitle(rev.title || '');
    setReviewText(rev.comment || '');
    setError(null);
    setIsFormOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!isAuthenticated) {
      setError('Please sign in to submit a product review.');
      return;
    }

    const cleanComment = reviewText.trim();
    if (cleanComment.length < 5) {
      setError('Review comments must be at least 5 characters long.');
      return;
    }

    setIsSubmitting(true);
    const endpoint = editingReviewId
      ? `/products/reviews/${encodeURIComponent(editingReviewId)}`
      : `/products/${encodeURIComponent(productId)}/reviews`;
    const method = editingReviewId ? 'PUT' : 'POST';

    const res = await apiRequest(endpoint, {
      method,
      body: JSON.stringify({
        rating,
        title: reviewTitle.trim(),
        comment: cleanComment
      })
    });

    if (res.success && res.review) {
      await fetchReviews();
      resetForm();
      setIsFormOpen(false);
      setSubmitted(editingReviewId ? 'Your review has been updated.' : 'Thank you! Your product review has been published.');
      setTimeout(() => setSubmitted(''), 4000);
    } else {
      setError(res.error || 'Failed to save your review. Please try again.');
    }
    setIsSubmitting(false);
  };

  const handleDeleteReview = async (rev) => {
    const confirmed = await confirm({
      title: 'Delete Review?',
      message: isClientAdmin && !rev.isOwnReview
        ? `Remove review by ${rev.userName || 'Customer'} from public view?`
        : 'Are you sure you want to permanently remove your review?',
      confirmText: 'Delete Review',
      cancelText: 'Keep Review',
      variant: 'danger',
      icon: Trash2
    });
    if (!confirmed) return;

    const res = await apiRequest(`/products/reviews/${encodeURIComponent(rev.id)}`, {
      method: 'DELETE'
    });
    if (res.success) {
      await fetchReviews();
      if (editingReviewId === rev.id) {
        resetForm();
        setIsFormOpen(false);
      }
      setSubmitted('Review removed.');
      setTimeout(() => setSubmitted(''), 3000);
    } else {
      setError(res.error || 'Failed to delete review.');
    }
  };

  const handleModerateReject = async (rev) => {
    const res = await apiRequest(`/products/reviews/${encodeURIComponent(rev.id)}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status: 'rejected' })
    });
    if (res.success) {
      await fetchReviews();
    }
  };

  const formatReviewDate = (dateVal) => {
    if (!dateVal) return '';
    try {
      return new Date(dateVal).toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });
    } catch {
      return '';
    }
  };

  return (
    <div className="border-t border-white/[0.06] pt-10 space-y-6">
      {/* Reviews Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-heading text-2xl sm:text-3xl uppercase font-bold text-[#F5F4F2] tracking-wide">
              Customer Reviews
            </h3>
            <span className="text-xs font-mono text-[#8C8C8C] bg-[#1A1A1A] px-2 py-0.5 border border-[#2E2E2E]">
              {reviews.length} {reviews.length === 1 ? 'Review' : 'Reviews'}
            </span>
          </div>
          {reviews.length > 0 && averageRating > 0 && (
            <div className="flex items-center gap-2 mt-1">
              <div className="flex text-[#E11D2E]">
                {[...Array(5)].map((_, i) => (
                  <Star
                    key={i}
                    className={`w-4 h-4 ${i < Math.round(averageRating) ? 'fill-[#E11D2E]' : 'text-[#333333]'}`}
                  />
                ))}
              </div>
              <span className="text-xs font-mono text-[#F5F4F2] font-bold">
                {averageRating.toFixed(1)} out of 5
              </span>
            </div>
          )}
        </div>

        {isAuthenticated ? (
          (!userHasReviewed || isFormOpen) && (
            <button
              type="button"
              onClick={() => {
                if (isFormOpen) {
                  resetForm();
                  setIsFormOpen(false);
                } else {
                  resetForm();
                  setIsFormOpen(true);
                }
              }}
              className="px-5 py-2.5 bg-[#1F1F1F] hover:bg-[#282828] text-[#F5F4F2] border border-[#333333] hover:border-[#E11D2E] font-heading uppercase text-xs tracking-wider font-bold transition-colors cursor-pointer"
            >
              {isFormOpen ? 'Cancel' : 'Write A Review'}
            </button>
          )
        ) : (
          <Link
            to="/login"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1F1F1F] hover:bg-[#282828] text-[#F5F4F2] border border-[#333333] hover:border-[#E11D2E] font-heading uppercase text-xs tracking-wider font-bold transition-colors"
          >
            <Lock className="w-3.5 h-3.5 text-[#E11D2E]" />
            <span>Sign In to Review</span>
          </Link>
        )}
      </div>

      {submitted && (
        <div className="p-4 bg-emerald-950/40 border border-emerald-800 text-emerald-300 text-xs font-mono flex items-center gap-2">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span>{submitted}</span>
        </div>
      )}

      {/* Review Submission / Edit Form */}
      {isFormOpen && isAuthenticated && (
        <form onSubmit={handleSubmit} className="p-6 bg-[#161616] border border-[#2A2A2A] space-y-4">
          <div className="flex items-center justify-between border-b border-[#242424] pb-3">
            <span className="text-xs font-mono uppercase tracking-widest text-[#E11D2E]">
              {editingReviewId ? 'UPDATE YOUR REVIEW' : 'SUBMIT FORMULATION FEEDBACK'}
            </span>
            <span className="text-xs text-[#8C8C8C] font-mono">
              {productName}
            </span>
          </div>

          {error && (
            <div className="p-2.5 bg-red-950/40 border border-red-800 text-red-300 text-xs font-mono">
              {error}
            </div>
          )}

          {/* Star Rating Select */}
          <div className="space-y-1">
            <label className="text-xs font-mono uppercase tracking-wider text-[#8C8C8C] block">
              Rating
            </label>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  onMouseEnter={() => setHoverRating(star)}
                  onMouseLeave={() => setHoverRating(0)}
                  className="p-1 text-[#E11D2E] focus:outline-none cursor-pointer"
                  aria-label={`Rate ${star} stars`}
                >
                  <Star
                    className={`w-6 h-6 transition-colors ${
                      star <= (hoverRating || rating) ? 'fill-[#E11D2E] text-[#E11D2E]' : 'text-[#333333]'
                    }`}
                  />
                </button>
              ))}
              <span className="ml-2 text-xs font-mono text-[#F5F4F2]">
                {rating} / 5 Stars
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="review-title" className="text-xs font-mono uppercase tracking-wider text-[#8C8C8C] block">
              Review Headline
            </label>
            <input
              id="review-title"
              type="text"
              maxLength={140}
              value={reviewTitle}
              onChange={(e) => setReviewTitle(e.target.value)}
              placeholder="e.g. Clean mixability, zero bloating"
              className="w-full bg-[#111111] border border-[#2E2E2E] focus:border-[#E11D2E] px-3.5 py-2.5 text-xs text-[#F5F4F2] focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="review-comment" className="text-xs font-mono uppercase tracking-wider text-[#8C8C8C] block">
              Detailed Comments <span className="text-[#E11D2E]">*</span>
            </label>
            <textarea
              id="review-comment"
              rows={4}
              required
              minLength={5}
              maxLength={2000}
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              placeholder="Describe your experience regarding taste, mixability, digestion, and performance results..."
              className="w-full bg-[#111111] border border-[#2E2E2E] focus:border-[#E11D2E] px-3.5 py-2.5 text-xs text-[#F5F4F2] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-[11px] font-mono text-[#555555]">
              Verified Purchase badge is automatically checked against completed orders.
            </span>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 bg-[#E11D2E] hover:bg-[#AC1721] disabled:opacity-50 text-[#F5F4F2] font-heading uppercase tracking-wider text-xs font-bold transition-colors cursor-pointer"
            >
              {isSubmitting ? 'Saving...' : editingReviewId ? 'Save Changes' : 'Submit Review'}
            </button>
          </div>
        </form>
      )}

      {/* Reviews List */}
      <div className="space-y-4">
        {isLoading ? (
          <div className="p-8 bg-[#161616] border border-[#242424] text-center text-xs font-mono text-[#8C8C8C]">
            Loading customer feedback...
          </div>
        ) : reviews.length === 0 ? (
          <div className="p-8 bg-[#161616] border border-[#242424] text-center space-y-2">
            <MessageSquare className="w-8 h-8 text-[#444444] mx-auto" />
            <h4 className="font-heading text-lg uppercase text-[#F5F4F2] font-bold">
              No Reviews Yet
            </h4>
            <p className="text-xs text-[#8C8C8C] max-w-sm mx-auto font-body">
              Be the first to share your experience with this formulation once you sign in.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#222222]">
            {reviews.map((rev) => (
              <div key={rev.id} className="py-5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="flex text-[#E11D2E] shrink-0">
                      {[...Array(5)].map((_, i) => (
                        <Star
                          key={i}
                          className={`w-3.5 h-3.5 ${i < rev.rating ? 'fill-[#E11D2E]' : 'text-[#333333]'}`}
                        />
                      ))}
                    </div>
                    {rev.title && (
                      <span className="font-heading font-bold text-sm text-[#F5F4F2] truncate">
                        {rev.title}
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-mono text-[#666666] shrink-0">
                    {formatReviewDate(rev.createdAt)}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-[#AAAAAA] font-body leading-relaxed">
                  {rev.comment}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-mono text-[#8C8C8C]">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#D0D0D0]">{rev.userName || 'Customer'}</span>
                    {rev.isVerifiedPurchase && (
                      <>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <ShieldCheck className="w-3 h-3" />
                          Verified Purchase
                        </span>
                      </>
                    )}
                  </div>

                  {(rev.isOwnReview || isClientAdmin) && (
                    <div className="flex items-center gap-3">
                      {rev.isOwnReview && (
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(rev)}
                          className="inline-flex items-center gap-1 text-[#A0A0A0] hover:text-[#F5F4F2] transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      )}
                      {isClientAdmin && !rev.isOwnReview && (
                        <button
                          type="button"
                          onClick={() => handleModerateReject(rev)}
                          className="text-[#EAB308] hover:underline cursor-pointer"
                        >
                          Hide
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteReview(rev)}
                        className="inline-flex items-center gap-1 text-[#E11D2E] hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
