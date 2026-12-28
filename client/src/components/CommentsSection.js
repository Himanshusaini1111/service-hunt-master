import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { Avatar, Button, Input, message, Spin, Empty } from 'antd';
import { UserOutlined, SendOutlined, LikeOutlined, MessageOutlined } from '@ant-design/icons';

const { TextArea } = Input;

const CommentsSection = ({ serviceId }) => {
    const [comments, setComments] = useState([]);
    const [commentText, setCommentText] = useState('');
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [showAll, setShowAll] = useState(false);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(true);
    const [totalComments, setTotalComments] = useState(0);
    const commentsEndRef = useRef(null);

    const currentUser = (() => {
        try {
            return JSON.parse(localStorage.getItem('currentUser') || 'null');
        } catch {
            return null;
        }
    })();
    const isLoggedIn = Boolean(currentUser && currentUser._id && localStorage.getItem('authToken'));

    const fetchComments = useCallback(async (loadAll = false, currentPage = 1) => {
        setLoading(true);
        try {
            const limit = loadAll ? 100 : 5;
            const response = await axios.get(`/api/comments?serviceid=${serviceId}&limit=${limit}&page=${currentPage}`);
            const data = response.data;
            const list = data.comments || data;
            
            if (loadAll) {
                setComments(list);
                setShowAll(true);
                setHasMore(false);
            } else {
                if (currentPage === 1) {
                    setComments(list);
                } else {
                    setComments(prev => [...prev, ...list]);
                }
                setHasMore(list.length === limit);
                setTotalComments(data.total || list.length);
            }
        } catch (err) {
            console.error('Error fetching comments:', err);
            message.error('Failed to load comments');
        } finally {
            setLoading(false);
        }
    }, [serviceId]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!isLoggedIn) {
            message.warning('Please log in to post a comment.');
            return;
        }
        if (!commentText.trim()) {
            message.warning('Please enter a comment');
            return;
        }

        setSubmitting(true);
        try {
            const response = await axios.post('/api/comments', { 
                serviceid: serviceId, 
                text: commentText.trim()
            });
            
            const newComment = response.data;
            setComments(prev => [newComment, ...prev]);
            setTotalComments(prev => prev + 1);
            setCommentText('');
            message.success('Comment posted successfully!');
            
            // Scroll to new comment
            setTimeout(() => {
                commentsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
            }, 100);
        } catch (err) {
            console.error('Error posting comment:', err);
            if (err.response?.status === 401) {
                message.error('Session expired. Please log in again to comment.');
            } else {
                message.error(err.response?.data?.message || 'Failed to post comment. Please try again.');
            }
        } finally {
            setSubmitting(false);
        }
    };

    const loadMoreComments = () => {
        const nextPage = page + 1;
        setPage(nextPage);
        fetchComments(false, nextPage);
    };

    useEffect(() => {
        fetchComments(false, 1);
    }, [fetchComments]);

    const getTimeAgo = (date) => {
        const now = new Date();
        const commentDate = new Date(date);
        const diffMs = now - commentDate;
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMins / 60);
        const diffDays = Math.floor(diffHours / 24);

        if (diffMins < 1) return 'Just now';
        if (diffMins < 60) return `${diffMins} minutes ago`;
        if (diffHours < 24) return `${diffHours} hours ago`;
        if (diffDays < 7) return `${diffDays} days ago`;
        return commentDate.toLocaleDateString();
    };

    return (
        <div>
            {/* Comment Form */}
            <div style={{
                marginBottom: '32px',
                padding: '20px',
                backgroundColor: '#fafafa',
                borderRadius: '8px',
                border: '1px solid #e8e8e8'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                    <Avatar icon={<UserOutlined />} />
                    <span style={{ fontWeight: '500', fontSize: '14px' }}>Write a comment</span>
                </div>
                {isLoggedIn ? (
                    <form onSubmit={handleSubmit}>
                        <TextArea
                            rows={3}
                            placeholder="Share your thoughts about this service..."
                            value={commentText}
                            onChange={(e) => setCommentText(e.target.value)}
                            style={{ marginBottom: '12px', borderRadius: '8px' }}
                            maxLength={500}
                            showCount
                        />
                        <Button
                            type="primary"
                            htmlType="submit"
                            loading={submitting}
                            icon={<SendOutlined />}
                            style={{ backgroundColor: '#007185', borderColor: '#007185' }}
                        >
                            Post Comment
                        </Button>
                    </form>
                ) : (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                        <span style={{ fontSize: '14px', color: '#475569' }}>
                            Please log in to post a comment or ask a question.
                        </span>
                        <Link
                            to="/login"
                            style={{
                                backgroundColor: '#007185',
                                color: '#fff',
                                padding: '7px 16px',
                                borderRadius: '6px',
                                textDecoration: 'none',
                                fontSize: '13px',
                                fontWeight: '600'
                            }}
                        >
                            Log In
                        </Link>
                    </div>
                )}
            </div>

            {/* Comments List */}
            <div>
                <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '20px',
                    paddingBottom: '12px',
                    borderBottom: '1px solid #e8e8e8'
                }}>
                    <h4 style={{ margin: 0, fontSize: '16px', fontWeight: '500' }}>
                        <MessageOutlined style={{ marginRight: '8px' }} />
                        Customer Comments ({totalComments || comments.length})
                    </h4>
                    {!showAll && comments.length > 3 && (
                        <Button type="link" onClick={() => fetchComments(true)} style={{ color: '#007185' }}>
                            View all
                        </Button>
                    )}
                </div>

                {loading && comments.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '40px' }}>
                        <Spin />
                    </div>
                ) : comments.length > 0 ? (
                    <div style={{ maxHeight: showAll ? 'none' : '500px', overflowY: 'auto' }}>
                        {comments.map((comment, index) => (
                            <div
                                key={comment._id || index}
                                style={{
                                    padding: '16px',
                                    borderBottom: '1px solid #f0f0f0',
                                    transition: 'background-color 0.2s ease',
                                    backgroundColor: index % 2 === 0 ? '#fff' : '#fafafa'
                                }}
                                onMouseEnter={(e) => {
                                    e.currentTarget.style.backgroundColor = '#f5f5f5';
                                }}
                                onMouseLeave={(e) => {
                                    e.currentTarget.style.backgroundColor = index % 2 === 0 ? '#fff' : '#fafafa';
                                }}
                            >
                                <div style={{ display: 'flex', gap: '12px', marginBottom: '8px' }}>
                                    <Avatar icon={<UserOutlined />} size="small" />
                                    <div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                                            <span style={{ fontWeight: '500', fontSize: '13px', color: '#333' }}>
                                                {comment.userName || 'Customer'}
                                            </span>
                                            <span style={{ fontSize: '11px', color: '#999' }}>
                                                {getTimeAgo(comment.createdAt || comment.date)}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                                <p style={{
                                    margin: 0,
                                    marginLeft: '40px',
                                    fontSize: '14px',
                                    color: '#555',
                                    lineHeight: '1.6',
                                    wordBreak: 'break-word'
                                }}>
                                    {comment.text}
                                </p>
                            </div>
                        ))}
                        <div ref={commentsEndRef} />
                    </div>
                ) : (
                    <Empty
                        description="No comments yet. Be the first to share your thoughts!"
                        style={{ padding: '40px 20px' }}
                    />
                )}

                {!showAll && hasMore && comments.length > 0 && comments.length >= 5 && (
                    <div style={{ textAlign: 'center', marginTop: '20px' }}>
                        <Button
                            onClick={loadMoreComments}
                            loading={loading}
                            style={{ color: '#007185', borderColor: '#007185' }}
                        >
                            Load More Comments
                        </Button>
                    </div>
                )}
            </div>
        </div>
    );
};

export default CommentsSection;